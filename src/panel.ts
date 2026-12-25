// 左上にまとめた道具と欄。機能ごとのユーザーフローと、その操作、確かめること、コメントの一覧。
import { letter, type Files } from "./design.ts";
import { el } from "./dom.ts";
import { family, said, tree, wayTo, type Scene } from "./flows.ts";
import { button, icon, tool, type IconName } from "./ui.ts";
import type { Check, Comment, Feature, Flow, Step, Swap, Verdict } from "./types.ts";

/** 名前を付けて作るフロー。from は、どの枠から分けるか。無ければ新しく開く所から */
export interface Draft { title: string; name?: string; from?: { feature: string; flow: string; after: number }; open?: string; steps?: Step[]; swap?: Swap; /** もとの記録 */ used?: string[] }
export interface Hooks {
  files: Files;
  verdict: (id: string) => Verdict | undefined;
  running: () => string | null;
  run: (id: string) => void;
  /** 作る。touch なら、その画面へ移って触って続ける */
  make: (draft: Draft, given: { name: string; feature: string; open: string }, touch: boolean) => Promise<string | null>;
  save: (feature: Feature) => Promise<unknown>;
  /** フローの終わりの画面へ移り、続きを触って足す */
  go: (feature: string, flow: string) => void;
  /** 確かめる所を、俯瞰の枠から選ぶ */
  aim: (feature: string, flow: string) => void;
  chose: () => void;
  bring: (id: string, check?: Check) => void;
  ring: (id: string, check: Check | null) => void;
  read: (comment: Comment) => void;
}

const MARKS: Record<"ok" | "wrong" | "todo" | "none" | "running", [IconName, string]> = {
  ok: ["check", "最後まで流れました"], wrong: ["close", "だめな所があります"], todo: ["feature", "まだ無い操作があります"], none: ["feature", "まだ流していません"], running: ["again", "流しています"],
};
export const stateOf = (verdict: Verdict | undefined) => !verdict ? "none" : Object.keys(verdict.wrong).length || verdict.stopped && !verdict.stopped.todo ? "wrong" : verdict.stopped ? "todo" : "ok";

export class Panel {
  readonly root = el("div", { className: "body" });
  /** 選んでいるフロー */
  chosen: { feature: string; flow: string } | null = null;
  readonly #hooks: Hooks;
  readonly #folds = new Map<string, boolean>();
  /** 1回押して、もう1回押すのを待っている「消す」 */
  #sure = "";
  readonly #form = el("div");
  readonly #list = el("div");

  constructor(hooks: Hooks) {
    this.#hooks = hooks;
    this.root.append(this.#form, this.#list);
  }
  choose(feature: string, flow: string) {
    this.chosen = { feature, flow };
    this.#folds.set(feature, true);
    this.draw();
    this.#hooks.chose();
    this.#list.querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest" });
  }
  leave() { this.chosen = null; this.draw(); this.#hooks.chose(); }

  draw() {
    const { features, comments } = this.#hooks.files.now;
    const typed = this.#list.querySelector<HTMLInputElement>("input.todo");
    const [words, focus] = [typed?.value ?? "", typed && typed.getRootNode() instanceof ShadowRoot && (typed.getRootNode() as ShadowRoot).activeElement === typed];
    this.#list.replaceChildren(
      ...features.length ? features.map((feature) => this.#feature(feature)) : [el("p", { className: "quiet" }, "まだフローがありません。＋ から作るか、画面を触ってから残してください")],
      this.#comments(comments));
    const next = this.#list.querySelector<HTMLInputElement>("input.todo");
    if (next && words) next.value = words;
    if (next && focus) next.focus();
  }

  #fold(id: string, mark: IconName, name: string, tail: string, begin: boolean, ...inside: (Node | string)[]): HTMLElement {
    const root = el("details", { open: this.#folds.get(id) ?? begin }, el("summary", {}, el("span", { className: "mark" }, icon(mark), icon("next")), el("b", {}, name), el("small", {}, tail)), el("div", { className: "inside" }, ...inside));
    root.addEventListener("toggle", () => { this.#folds.set(id, root.open); });
    return root;
  }
  #feature(feature: Feature) {
    const { id, title, flows } = feature;
    const good = flows.filter(({ name }) => stateOf(this.#hooks.verdict(`${id}/${name}`)) === "ok").length;
    return this.#fold(id, "feature", title, flows.length ? `${good} / ${flows.length}` : "", flows.some(({ start }) => "open" in start && start.open.split(/[?#]/)[0] === location.pathname),
      ...flows.length ? tree(feature).map(({ flow, depth }) => this.#flow(feature, flow, depth)) : [el("p", { className: "quiet" }, "フローはまだありません")]);
  }
  #flow(feature: Feature, flow: Flow, depth: number) {
    const { verdict, running } = this.#hooks;
    const id = `${feature.id}/${flow.name}`;
    const chosen = this.chosen?.feature === feature.id && this.chosen.flow === flow.name;
    const state = running() === id ? "running" : stateOf(verdict(id));
    const mark = el("span", { className: `state ${state}`, role: "img", ariaLabel: MARKS[state][1], title: MARKS[state][1] }, ...state === "none" || state === "todo" ? [] : [icon(MARKS[state][0])]);
    const row = el("button", { type: "button", className: "item", onclick: () => { if (chosen) this.leave(); else this.choose(feature.id, flow.name); } }, mark, el("span", {}, flow.name));
    row.ariaPressed = String(chosen);
    const root = el("div", { className: "flow" }, row, ...chosen ? [this.#steps(feature, flow)] : []);
    root.style.setProperty("--depth", String(depth));
    return root;
  }
  #steps(feature: Feature, flow: Flow) {
    const { save, verdict, bring, go, aim, run } = this.#hooks;
    const id = `${feature.id}/${flow.name}`;
    const change = (next: Partial<Flow>) => void save({ ...feature, flows: feature.flows.map((x) => (x === flow ? { ...x, ...next } : x)) });
    const verdictNow = verdict(id);
    const list = el("ol", {}, ...(wayTo(feature, flow.name)?.scenes ?? []).map((scene, i) => this.#scene(scene, i, verdictNow, scene.own ? (sees) => change(scene.k ? { steps: flow.steps.map((step, n) => (n === scene.k - 1 ? { ...step, sees } : step)) } : { sees }) : null, () => bring(scene.id))));
    const todo = el("input", { className: "todo", placeholder: "まだ無い操作を言葉で足す", ariaLabel: "まだ無い操作を言葉で足す", enterKeyHint: "done" });
    todo.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.isComposing || !todo.value.trim()) return;
      e.preventDefault();
      const label = todo.value.trim();
      todo.value = "";
      change({ steps: [...flow.steps, { kind: "todo", at: [], label }] });
    });
    const children = feature.flows.filter(({ start }) => "from" in start && start.from === flow.name).length;
    return el("div", { className: "steps" }, list, todo, el("div", { className: "row" },
      tool("run", "このフローを流す", () => run(id)), tool("more", "触って続きを足す", () => go(feature.id, flow.name)), tool("eye", "見えるはずの所を足す", () => aim(feature.id, flow.name)),
      button(this.#sure !== id ? "消す" : children ? "分けた物も消す" : "本当に消す", () => {
        if (this.#sure === id) { this.#sure = ""; void this.#gone(feature, flow.name); return; }
        this.#sure = id;
        setTimeout(() => { this.#sure = ""; this.draw(); }, 3000);
        this.draw();
      })));
  }
  async #gone(feature: Feature, name: string) {
    const all = family(feature, name);
    await this.#hooks.save({ ...feature, flows: feature.flows.filter((x) => !all.includes(x.name)) });
    this.leave();
  }
  #scene({ id, k, own, step, sees }: Scene, i: number, verdict: Verdict | undefined, change: ((sees: Check[]) => void) | null, go: () => void) {
    const why = own ? verdict?.wrong[k] ?? (verdict?.stopped?.at === k && !verdict.stopped.todo ? verdict.stopped.why : "") : "";
    const row = el("button", { type: "button", className: own ? "step" : "step old", onclick: go }, el("small", {}, String(i + 1)), el("span", {}, !step ? "開く" : said(step)));
    if (step?.kind === "todo") row.classList.add("todo");
    return el("li", {}, row, ...own ? sees.map((check) => {
      const line = el("div", { className: "see" }, icon("eye"), el("button", { type: "button", onclick: () => this.#hooks.bring(id, check) }, check.text === undefined ? check.label : `「${check.text}」`), ...change ? [tool("close", "外す", () => change(sees.filter((x) => x !== check)))] : []);
      line.addEventListener("pointerenter", () => this.#hooks.ring(id, check));
      line.addEventListener("pointerleave", () => this.#hooks.ring(id, null));
      return line;
    }) : [], ...why ? [el("p", { className: "why" }, why)] : []);
  }

  /** 名前を付けて、フローを作る */
  ask(draft: Draft) {
    const { files, make } = this.#hooks;
    const NEW = "";
    const name = el("input", { placeholder: "例: 請求の内訳を確かめる", ariaLabel: "フローの名前", value: draft.name ?? "" });
    const { features } = files.now;
    const page = draft.open ?? location.pathname;
    const near = features.find(({ flows }) => flows.some(({ start }) => "open" in start && start.open.split(/[?#]/)[0] === page.split(/[?#]/)[0]));
    const feature = el("select", { ariaLabel: "機能" }, ...features.map(({ id, title }) => el("option", { value: id, selected: id === near?.id }, title)), el("option", { value: NEW, selected: !near }, "新しい機能"));
    const title = el("input", { placeholder: "新しい機能の名前", ariaLabel: "新しい機能の名前", hidden: feature.value !== NEW });
    const open = el("input", { ariaLabel: "開くページ", value: page });
    const why = el("p", { className: "why" });
    feature.onchange = () => { title.hidden = feature.value !== NEW; };
    const send = async (touch: boolean) => {
      why.textContent = !name.value.trim() ? "名前を入れてください" : !draft.from && feature.value === NEW && !title.value.trim() ? "機能の名前を入れてください" : "";
      if (why.textContent) return;
      why.textContent = await make(draft, { name: name.value.trim(), feature: draft.from?.feature ?? (feature.value || title.value.trim()), open: open.value.trim() }, touch) ?? "";
      if (!why.textContent) this.#form.replaceChildren();
    };
    const form = el("form", { className: "make" }, el("b", {}, draft.title), name,
      ...draft.from ? [] : [feature, title, ...draft.steps ? [] : [el("label", {}, "開くページ", open)]], why,
      el("div", { className: "row" }, button("やめる", () => this.#form.replaceChildren()),
        ...draft.steps ? [button("残す", () => void send(false), "strong")] : [button("言葉で書く", () => void send(false)), button("触って作る", () => void send(true), "strong")]));
    form.addEventListener("submit", (e) => { e.preventDefault(); void send(!draft.steps); });
    this.#form.replaceChildren(form);
    name.focus();
  }

  #comments(comments: Comment[]) {
    const left = comments.filter(({ done }) => !done).length;
    const copy = button("まとめてコピー", async () => { await navigator.clipboard.writeText(letter(this.#hooks.files.now)); copy.textContent = "コピーしました"; }, "small");
    return this.#fold("comments", "comment", "コメント", left ? String(left) : "", false, el("ol", {}, ...comments.map((note) => {
      const row = el("button", { type: "button", className: "item", onclick: () => this.#hooks.read(note) }, el("span", {}, note.text), el("small", {}, note.done ? "対応済み" : note.replies?.at(-1)?.by === "agent" ? "返信あり" : ""));
      row.classList.toggle("bare", Boolean(note.done));
      return el("li", {}, row);
    })), ...left ? [copy] : comments.length ? [] : [el("p", { className: "quiet" }, "まだありません")]);
  }
}
