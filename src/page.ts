// 開いた時からの操作と通信の返事を記録し、残した状態なら同じ返事を返して操作をやり直す。アプリの script より先に動かす。
import { find, labelOf, pathOf, sleep } from "./dom.ts";
import { scroll, scrolled } from "./snapshot.ts";
import { marks, readStorages, writeStorages } from "./store.ts";
import type { Exchange, Frame, Reply, Step, Take } from "./types.ts";

/** 人が押した時と同じく、焦点の枠を出さない */
const QUIET_FOCUS: FocusOptions & { focusVisible: boolean } = { preventScroll: true, focusVisible: false };
const NO_BODY = [101, 204, 205, 304];
const DROPPED = ["content-encoding", "content-length", "set-cookie"];
const TYPED = "input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=reset], [type=file]), textarea, select";

export class Page {
  /** やり直し終わるまで true */
  restoring: boolean;
  readonly #opened = location.href;
  readonly #storages;
  readonly #exchanges: Exchange[] = [];
  #steps: Step[] = [];
  #pointer?: Step;
  readonly #host: HTMLElement;
  readonly #frame: Promise<Frame | undefined>;
  readonly #used = new Map<string, number>();
  #busy = 0;

  constructor(host: HTMLElement, restore: { storages: Take["storages"]; frame: Promise<Frame | undefined> } | null) {
    this.#host = host;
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
      steps: this.#pointer ? [...this.#steps, this.#pointer] : [...this.#steps], exchanges: this.#exchanges.map((x) => ({ ...x })),
    };
  }

  /** 残した操作を順にやり直す。押す物が無くなっていた操作は飛ばし、その数を返す */
  async replay() {
    const frame = await this.#frame;
    let skipped = 0;
    if (document.readyState === "loading") await new Promise((done) => document.addEventListener("DOMContentLoaded", done, { once: true }));
    // 届かない画像やフォントがあると load は来ないので、長くは待たない
    if (document.readyState !== "complete") await Promise.race([new Promise((done) => addEventListener("load", done, { once: true })), sleep(800)]);
    await this.#quiet();
    for (const step of frame?.steps ?? []) {
      const target = await this.#appear(step);
      if (!target) { skipped++; continue; }
      perform(step, target);
      if (step.kind !== "point") this.#steps.push(step);
      await this.#quiet();
    }
    scroll(frame?.scroll ?? []);
    await this.#quiet();
    this.restoring = false;
    return skipped;
  }

  async #appear({ at }: Step) {
    for (let i = 0; i < 25; i++) {
      const target = find(at);
      if (target) return target;
      await sleep(20);
    }
    return null;
  }
  /** 返事が全部届き、画面の変化が止まるまで待つ */
  async #quiet() {
    let changed = performance.now();
    const watch = new MutationObserver(() => { changed = performance.now(); });
    watch.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    const limit = performance.now() + 2000;
    while (performance.now() < limit && (this.#busy || performance.now() - changed < 50)) await sleep(10);
    watch.disconnect();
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
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      const { method, url, signal } = request;
      if (request.headers.get("accept") === "text/x-vite-ping") return real(request);
      const exchange: Exchange = { method, url, body: "", reply: { kind: "waiting" } };
      this.#exchanges.push(exchange);
      this.#busy++;
      try {
        if (request.body) exchange.body = await request.clone().text();
        const reply = this.#recorded(await this.#frame, exchange);
        if (reply) {
          exchange.reply = reply;
          if (reply.kind === "failed") throw new TypeError("Failed to fetch");
          if (reply.kind === "response") return respond(reply, url);
          return await new Promise<Response>((_, fail) => {
            this.#busy--;
            signal.addEventListener("abort", () => { this.#busy++; fail(signal.reason); }, { once: true });
          });
        }
        if (this.restoring && !["GET", "HEAD"].includes(method)) throw new TypeError("やり直しの途中なので、残していない書き込みは送りません");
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
    };
  }

  #did(step: Step) {
    this.#steps.push(step);
    const now = marks.get("now");
    if (now && !now.cause) marks.set("now", { ...now, cause: { label: step.label, at: step.at } });
  }
  #watchInput() {
    /** この操作の先。debug mode 自身と、script が起こした物は除く */
    const target = (e: Event) => {
      const [first] = e.composedPath();
      return e.isTrusted && first instanceof Element && !e.composedPath().includes(this.#host) ? first : null;
    };
    const on = <K extends keyof WindowEventMap>(type: K, take: (e: WindowEventMap[K], at: Element) => void) =>
      window.addEventListener(type, (e) => { const at = target(e); if (at) take(e, at); }, { capture: true, passive: true });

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
      const step: Step = { kind: "input", at: pathOf(at), label: labelOf(at), value: at.value };
      const last = this.#steps.at(-1);
      // 続けて打った字は1つにまとめる
      if (last?.kind === "input" && last.at.join() === step.at.join()) this.#steps[this.#steps.length - 1] = step;
      else this.#did(step);
    });
    on("keydown", ({ key, code, ctrlKey, metaKey, altKey, shiftKey, isComposing }, at) => {
      if (isComposing || ["Shift", "Control", "Alt", "Meta", "Tab"].includes(key) || shortcut({ altKey, code })) return;
      if (at.matches(TYPED) && (key.length === 1 || ["Backspace", "Delete"].includes(key))) return;
      this.#did({ kind: "key", at: pathOf(at), label: `${key} キー`, key, code, mods: { ctrlKey, metaKey, altKey, shiftKey } });
    });
    on("pointermove", ({ clientX, clientY, pointerType }, at) => {
      if (pointerType !== "mouse") return;
      const box = at.getBoundingClientRect();
      this.#pointer = { kind: "point", at: pathOf(at), label: labelOf(at), x: (clientX - box.left) / box.width, y: (clientY - box.top) / box.height };
    });
    document.addEventListener("pointerleave", () => { this.#pointer = undefined; });
    window.addEventListener("pointerover", (e) => { if (e.composedPath().includes(this.#host)) this.#pointer = undefined; }, { capture: true, passive: true });
  }
}

export const shortcut = ({ altKey, code }: { altKey: boolean; code: string }) => altKey && code === "KeyS" ? "keep" : altKey && code === "KeyV" ? "overview" : null;

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const isField = (node: Element): node is Field => node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement;

function respond({ status, statusText, headers, body }: Extract<Reply, { kind: "response" }>, url: string) {
  const response = new Response(NO_BODY.includes(status) ? null : body, { status, statusText, headers });
  Object.defineProperty(response, "url", { value: url });
  return response;
}

function perform(step: Step, target: Element) {
  const box = target.getBoundingClientRect();
  const [x, y] = step.kind === "point" ? [step.x, step.y] : [0.5, 0.5];
  const at = { bubbles: true, cancelable: true, composed: true, view: window, clientX: box.left + box.width * x, clientY: box.top + box.height * y };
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
    case "point":
      for (const type of ["pointerover", "pointermove"]) target.dispatchEvent(new PointerEvent(type, pointer));
      for (const type of ["mouseover", "mousemove"]) target.dispatchEvent(new MouseEvent(type, at));
      return;
    default: {
      const never: never = step;
      throw new Error(`知らない操作: ${JSON.stringify(never)}`);
    }
  }
}
