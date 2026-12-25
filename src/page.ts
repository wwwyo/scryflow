// 開いた時からの操作と通信の返事を記録し、残した状態なら同じ返事を返して操作をやり直す。アプリの script より先に動かす。
import { labelOf, pathOf, reveal, seek, sleep } from "./dom.ts";
import { swapped } from "./reply.ts";
import { scroll, scrolled } from "./snapshot.ts";
import { readStorages, writeStorages } from "./store.ts";
import type { Exchange, Frame, Reply, Step, Swap, Take } from "./types.ts";

/** 人が押した時と同じく、焦点の枠を出さない */
const QUIET_FOCUS: FocusOptions & { focusVisible: boolean } = { preventScroll: true, focusVisible: false };
const NO_BODY = [101, 204, 205, 304];
const DROPPED = ["content-encoding", "content-length", "set-cookie"];
const TYPED = "input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=reset], [type=file]), textarea, select";

/** debug mode 自身の通信に使う。記録に入らない */
export const realFetch = window.fetch.bind(window);

export class Page {
  /** 操作の直前と、操作の後に呼ばれる */
  aim: (going: boolean) => void = () => {};
  did: (step: Step) => void = () => {};
  /** やり直し終わるまで true */
  restoring: boolean;
  readonly #opened = location.href;
  readonly #storages;
  readonly #exchanges: Exchange[] = [];
  #steps: Step[] = [];
  /** 書き込みの通信を止めた */
  held = false;
  readonly #host: HTMLElement | null;
  readonly #run: { swaps: Swap[]; writes: boolean } | null;
  readonly #frame: Promise<Frame | undefined>;
  readonly #used = new Map<string, number>();
  #busy = 0;

  constructor(host: HTMLElement | null, restore: { storages: Take["storages"]; frame: Promise<Frame | undefined> } | null, run: { swaps: Swap[]; writes: boolean } | null = null) {
    this.#host = host;
    this.#run = run;
    this.restoring = Boolean(restore);
    this.#frame = restore?.frame ?? Promise.resolve(undefined);
    if (restore) {
      history.scrollRestoration = "manual";
      writeStorages(restore.storages);
    }
    this.#storages = readStorages();
    this.#watchFetch();
    this.#watchInput();
  }

  take(): Take {
    return {
      opened: this.#opened, storages: this.#storages, scroll: scrolled(),
      steps: [...this.#steps], exchanges: this.#exchanges.map((x) => ({ ...x })),
    };
  }

  /** 残した操作を順にやり直す。押す物が無くなっていた操作は飛ばし、その数を返す */
  async replay() {
    const frame = await this.#frame;
    let skipped = 0;
    if (document.readyState === "loading") await new Promise((done) => document.addEventListener("DOMContentLoaded", done, { once: true }));
    // 届かない画像やフォントがあると load は来ないので、長くは待たない
    if (document.readyState !== "complete") await Promise.race([new Promise((done) => addEventListener("load", done, { once: true })), sleep(800)]);
    await this.quiet();
    for (const step of frame?.steps ?? []) if (!await this.act(step)) skipped++;
    scroll(frame?.scroll ?? []);
    await this.quiet();
    this.restoring = false;
    return skipped;
  }

  /** 操作を1つして、画面が落ち着くまで待つ。する所が無ければ false */
  async act(step: Step) {
    if (step.kind === "history") {
      const to = navigation.entries()[(navigation.currentEntry?.index ?? 0) + step.by];
      if (!to) return false;
      navigation.traverseTo(to.key);
      await sleep(50);
      await this.quiet();
      return true;
    }
    let target = seek(step);
    for (let i = 0; i < 25 && !target; i++) { await sleep(20); target = seek(step); }
    if (!target) return false;
    if (this.#run) reveal(target);
    perform(step, target);
    this.#steps.push(step);
    await this.quiet();
    return true;
  }
  /** 返事が全部届き、画面の変化が止まるまで待つ */
  async quiet() {
    let changed = performance.now();
    const watch = new MutationObserver(() => { changed = performance.now(); });
    watch.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    const scrolls = () => { changed = performance.now(); };
    document.addEventListener("scroll", scrolls, { capture: true, passive: true });
    const start = performance.now();
    const moving = () => document.getAnimations().some(({ playState, effect }) => playState === "running" && Number.isFinite(effect?.getComputedTiming().endTime));
    for (let now = start; this.#busy ? now < start + 10_000 : now < start + 2000 && (now - changed < 50 || moving()); now = performance.now()) await sleep(10);
    watch.disconnect();
    document.removeEventListener("scroll", scrolls, { capture: true });
  }

  /** 同じ依頼の返事を、残した順に返す。使い切ったら最後の返事を続ける */
  #recorded(frame: Frame | undefined, { method, url, body }: Exchange): Reply | null {
    const alike = frame?.exchanges.filter((x) => x.method === method && x.url === url) ?? [];
    const exact = alike.filter((x) => x.body === body);
    const from = exact.length ? exact : this.restoring ? alike : [];
    if (!from.length) return null;
    const key = `${method} ${url} ${exact.length ? body : ""}`;
    const nth = this.#used.get(key) ?? 0;
    this.#used.set(key, nth + 1);
    return (from[nth] ?? from.at(-1))?.reply ?? null;
  }

  #watchFetch() {
    const real = realFetch;
    window.fetch = Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const { method, url, signal } = request;
      if (request.headers.get("accept") === "text/x-vite-ping") return real(request);
      const exchange: Exchange = { method, url, body: "", reply: { kind: "waiting" } };
      this.#exchanges.push(exchange);
      this.#busy++;
      try {
        if (request.body) exchange.body = await request.clone().text();
        const swap = this.#run?.swaps.findLast((x) => x.method === method && x.path === new URL(url).pathname);
        const reply = swap ? await swapped(swap, () => real(request)) : this.#recorded(await this.#frame, exchange);
        if (reply) {
          exchange.reply = reply;
          if (reply.kind === "failed") throw new TypeError("Failed to fetch");
          if (reply.kind === "response") return respond(reply, url);
          return await new Promise<Response>((_, fail) => {
            this.#busy--;
            signal.addEventListener("abort", () => { this.#busy++; fail(signal.reason); }, { once: true });
          });
        }
        const asks = ["GET", "HEAD"].includes(method);
        if (!asks && this.#run && !this.#run.writes) { this.held = true; throw new TypeError("書き込みは送りません"); }
        if (this.restoring && !asks) throw new TypeError("やり直しの途中なので、残していない書き込みは送りません");
        const response = await real(request).catch((e: unknown) => {
          if (!signal.aborted) exchange.reply = { kind: "failed" };
          throw e;
        });
        void response.clone().blob().then((body) => {
          exchange.reply = { kind: "response", status: response.status, statusText: response.statusText, headers: [...response.headers].filter(([k]) => !DROPPED.includes(k)), body };
        }, () => {});
        return response;
      } finally {
        this.#busy--;
      }
    }, real);
  }

  #did(step: Step) {
    if (this.restoring) return;
    const last = this.#steps.at(-1);
    // 続けて打った字は1つにまとめる
    if (step.kind === "input" && last?.kind === "input" && last.at.join() === step.at.join()) this.#steps.pop();
    this.#steps.push(step);
    this.did(step);
  }
  #watchInput() {
    /** この操作の先。debug mode 自身と、script が起こした物は除く */
    const target = (e: Event) => {
      const [first] = e.composedPath();
      return e.isTrusted && first instanceof Element && !e.composedPath().includes(this.#host as EventTarget) ? first : null;
    };
    const on = <K extends keyof WindowEventMap>(type: K, take: (e: WindowEventMap[K], at: Element) => void) =>
      window.addEventListener(type, (e) => { const at = target(e); if (at) take(e, at); }, { capture: true, passive: true });

    on("pointerdown", () => { if (!this.restoring) this.aim(false); });
    let labelled: Element | null = null;
    on("click", (_, at) => {
      // label を押すと、中の入力欄にも click が届く。やり直す時も同じことが起きるので、label の方だけ残す
      if (at === labelled) return;
      labelled = at.closest("label")?.control ?? null;
      if (labelled === at) labelled = null;
      setTimeout(() => { labelled = null; });
      this.#did({ kind: "click", at: pathOf(at), label: labelOf(at) });
    });
    on("input", (_, at) => {
      if (!isField(at) || !at.matches(TYPED) || at.matches("[type=password]")) return;
      this.#did({ kind: "input", at: pathOf(at), label: labelOf(at), value: at.value });
    });
    on("keydown", ({ key, code, ctrlKey, metaKey, altKey, shiftKey, isComposing, repeat }, at) => {
      if (isComposing || ["Shift", "Control", "Alt", "Meta", "Tab"].includes(key) || shortcut({ altKey, code })) return;
      const typing = at.matches(TYPED) && (key.length === 1 || ["Backspace", "Delete"].includes(key));
      if (!this.restoring) this.aim(typing || repeat);
      if (typing) return;
      this.#did({ kind: "key", at: pathOf(at), label: `${key} キー`, key, code, mods: { ctrlKey, metaKey, altKey, shiftKey } });
    });
  }
}

export const shortcut = ({ altKey, code }: { altKey: boolean; code: string }) => !altKey ? null : code === "KeyV" ? "overview" : code === "KeyC" ? "comment" : code === "KeyR" ? "panel" : null;

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const isField = (node: Element): node is Field => node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement;

function respond({ status, statusText, headers, body }: Extract<Reply, { kind: "response" }>, url: string) {
  const response = new Response(NO_BODY.includes(status) ? null : body, { status, statusText, headers });
  Object.defineProperty(response, "url", { value: url });
  return response;
}

function perform(step: Exclude<Step, { kind: "history" }>, target: Element) {
  const box = target.getBoundingClientRect();
  const at = { bubbles: true, cancelable: true, composed: true, view: window, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
  const pointer = { ...at, pointerId: 1, isPrimary: true, pointerType: "mouse" };
  switch (step.kind) {
    case "click":
      if (target instanceof HTMLElement) target.closest<HTMLElement>("a, button, input, select, textarea, summary, [tabindex]")?.focus(QUIET_FOCUS);
      target.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, buttons: 1 }));
      target.dispatchEvent(new MouseEvent("mousedown", { ...at, buttons: 1 }));
      target.dispatchEvent(new PointerEvent("pointerup", pointer));
      target.dispatchEvent(new MouseEvent("mouseup", at));
      target.dispatchEvent(new PointerEvent("click", { ...pointer, detail: 1 }));
      return;
    case "input":
      if (!isField(target)) return;
      // React は要素に付けた setter で変化を見るので、元の setter で入れる
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(target), "value")?.set?.call(target, step.value);
      target.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      target.dispatchEvent(new Event("change", { bubbles: true }));
      return;
    case "key":
      for (const type of ["keydown", "keyup"]) target.dispatchEvent(new KeyboardEvent(type, { ...at, ...step.mods, key: step.key, code: step.code }));
      return;
    case "todo": return;
    default: {
      const never: never = step;
      throw new Error(`知らない操作: ${JSON.stringify(never)}`);
    }
  }
}
