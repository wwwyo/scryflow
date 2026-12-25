// 左の欄。機能ごとのユーザーフローと、その画面の一覧。
import type { Files } from "./design.ts";
import { el } from "./dom.ts";
import { wayTo, type Scene } from "./flows.ts";
import { button, icon, tool, type IconName } from "./ui.ts";
import type { Feature, Flow, Plan, Verdict } from "./types.ts";

export interface Hooks {
  files: Files;
  verdict: (id: string) => Verdict | undefined;
  /** 流しているフロー */
  running: () => string | null;
  /** 今開いている画面 */
  now: () => string | null;
  run: (id: string) => void;
  plan: (plan: Plan) => Promise<string | null>;
  chose: () => void;
  /** その画面を見せる */
  show: (id: string) => void;
}

const MARKS: Record<"ok" | "wrong" | "todo" | "none" | "running", [IconName, string]> = {
  ok: ["check", "最後まで流れました"], wrong: ["close", "だめな所があります"], todo: ["feature", "まだ無い画面があります"], none: ["feature", "まだ流していません"], running: ["again", "流しています"],
};
const stateOf = (verdict: Verdict | undefined) => !verdict ? "none" : Object.keys(verdict.wrong).length ? "wrong" : verdict.todo ? "todo" : "ok";

export class Panel {
  readonly root = el("div", { className: "body" });
  /** 選んでいるフローの id */
  chosen: string | null = null;
  readonly #hooks: Hooks;
  readonly #folds = new Map<string, boolean>();
  readonly #form = el("div");
  readonly #list = el("div");

  constructor(hooks: Hooks) {
    this.#hooks = hooks;
    this.root.append(this.#form, this.#list);
  }
  choose(id: string | null) {
    this.chosen = id;
    const feature = this.#hooks.files.features.find(({ flows }) => flows.some((x) => x.id === id));
    if (feature) this.#folds.set(feature.id, true);
    this.draw();
    this.#hooks.chose();
    this.#list.querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest" });
  }

  draw() {
    const { features, wrong } = this.#hooks.files;
    const typed = this.#list.querySelector<HTMLInputElement>("input.todo");
    const root = this.root.getRootNode();
    const [words, focus] = [typed?.value ?? "", typed && root instanceof ShadowRoot && root.activeElement === typed];
    this.#list.replaceChildren(
      ...wrong ? [el("p", { className: "why broken" }, wrong)] : [],
      ...features.length ? features.map((feature) => this.#feature(feature)) : wrong ? [] : [el("p", { className: "quiet" }, "まだフローがありません。tests/ に *.e2e.ts を書くか、＋ から作ってください")]);
    const next = this.#list.querySelector<HTMLInputElement>("input.todo");
    if (next && words) next.value = words;
    if (next && focus) next.focus();
  }

  #feature({ id, title, flows }: Feature): HTMLElement {
    const good = flows.filter((flow) => stateOf(this.#hooks.verdict(flow.id)) === "ok").length;
    const root = el("details", { open: this.#folds.get(id) ?? flows.length > 0 },
      el("summary", {}, el("span", { className: "mark" }, icon("feature"), icon("next")), el("b", {}, title), el("small", {}, flows.length ? `${good} / ${flows.length}` : "")),
      el("div", { className: "inside" }, ...flows.length ? flows.map((flow) => this.#flow(id, title, flow)) : [el("p", { className: "quiet" }, "フローはまだありません")]));
    root.addEventListener("toggle", () => { this.#folds.set(id, root.open); });
    return root;
  }
  #flow(file: string, feature: string, flow: Flow) {
    const { verdict, running } = this.#hooks;
    const chosen = this.chosen === flow.id;
    const state = running() === flow.id ? "running" : stateOf(verdict(flow.id));
    const mark = el("span", { className: `state ${state}`, role: "img", ariaLabel: MARKS[state][1], title: MARKS[state][1] }, ...state === "none" || state === "todo" ? [] : [icon(MARKS[state][0])]);
    const row = el("button", { type: "button", className: "item", onclick: () => this.choose(chosen ? null : flow.id) }, mark, el("span", {}, flow.name));
    row.ariaPressed = String(chosen);
    const root = el("div", { className: "flow" }, row, ...chosen ? [this.#screens(file, feature, flow)] : []);
    root.style.setProperty("--depth", String(flow.path.length - 1));
    return root;
  }
  #screens(file: string, feature: string, flow: Flow) {
    const { verdict, plan, run } = this.#hooks;
    const why = el("p", { className: "why" });
    const todo = el("input", { className: "todo", placeholder: "続きの画面を言葉で足す", ariaLabel: "続きの画面を言葉で足す", enterKeyHint: "done" });
    todo.addEventListener("keydown", async (e) => {
      const screen = todo.value.trim();
      if (e.key !== "Enter" || e.isComposing || !screen) return;
      e.preventDefault();
      todo.value = "";
      why.textContent = await plan({ file, feature, path: flow.path, after: 0, name: null, screen });
    });
    return el("div", { className: "steps" },
      el("ol", {}, ...wayTo(flow).map((scene, i) => this.#scene(scene, i, verdict(flow.id)))), todo, why,
      el("div", { className: "row" }, el("small", { title: file }, file), tool("run", "このフローを流す", () => run(flow.id))));
  }
  #scene({ id, k, own, screen }: Scene, i: number, verdict: Verdict | undefined) {
    const why = own ? verdict?.wrong[k] : undefined;
    const row = el("button", { type: "button", className: `step${own ? "" : " old"}${screen.body ? "" : " todo"}`, onclick: () => this.#hooks.show(id) }, el("small", {}, String(i + 1)), el("span", {}, screen.title));
    if (id === this.#hooks.now()) row.ariaCurrent = "true";
    return el("li", {}, row, ...why ? [el("p", { className: "why" }, why)] : []);
  }

  /** 言葉で、新しいフローを作る。from は、どの画面から分けるか */
  ask(from?: { feature: Feature; flow: Flow; k: number }) {
    const NEW = "";
    const { files: { features }, plan, now } = this.#hooks;
    const name = el("input", { placeholder: "例: 請求の内訳を確かめる", ariaLabel: "フローの名前" });
    const screen = el("input", { placeholder: "例: 内訳の表が開く", ariaLabel: "初めの画面" });
    const near = features.find(({ id }) => now()?.startsWith(`${id}/`)) ?? features[0];
    const feature = el("select", { ariaLabel: "機能" }, ...features.map(({ id, title }) => el("option", { value: id, selected: id === near?.id }, title)), el("option", { value: NEW, selected: !near }, "新しい機能"));
    const title = el("input", { placeholder: "新しい機能の名前", ariaLabel: "新しい機能の名前", hidden: feature.value !== NEW });
    feature.onchange = () => { title.hidden = feature.value !== NEW; };
    const why = el("p", { className: "why" });
    const form = el("form", { className: "make" }, el("b", {}, from ? `「${from.flow.screens[from.k]?.title}」から分ける` : "新しいフロー"),
      ...from ? [] : [feature, title], name, screen, why,
      el("div", { className: "row" }, button("やめる", () => this.#form.replaceChildren()), el("button", { className: "strong" }, "作る")));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const own = from?.feature ?? features.find(({ id }) => id === feature.value);
      const made: Plan = { file: own?.id ?? null, feature: own?.title ?? title.value.trim(), path: from?.flow.path ?? [], after: from ? from.k + 1 : 0, name: name.value.trim(), screen: screen.value.trim() };
      why.textContent = !made.feature ? "機能の名前を入れてください" : !made.name || !made.screen ? "フローの名前と、初めの画面を入れてください" : await plan(made);
      if (why.textContent) return;
      this.#form.replaceChildren();
      const flow = this.#hooks.files.features.flatMap(({ title: x, flows }) => x === made.feature ? flows : []).find(({ path }) => path.join("/") === [...made.path, made.name].join("/"));
      if (flow) this.choose(flow.id);
    });
    this.#form.replaceChildren(form);
    name.focus();
  }
}
