// 左の欄。機能ごとのユーザーフローと、その画面の一覧。Tests の間だけ、流した結果を付ける。
import type { Files } from "./design.ts";
import { el } from "./dom.ts";
import { wayTo, type Scene } from "./flows.ts";
import { markdown } from "./markdown.ts";
import { icon, type IconName } from "./ui.ts";
import type { Feature, Flow, Mode, Verdict } from "./types.ts";

export interface Hooks {
  files: Files;
  mode: () => Mode;
  verdict: (id: string) => Verdict | undefined;
  /** 流しているフロー */
  running: () => string | null;
  /** 今開いている画面 */
  now: () => string | null;
  chose: () => void;
  /** その画面を見せる */
  show: (id: string) => void;
}

const MARKS: Record<"ok" | "wrong" | "none" | "running", [IconName | null, string]> = { ok: ["check", "Passed"], wrong: ["close", "Failed"], none: [null, "Not run yet"], running: ["again", "Running"] };
const stateOf = (verdict: Verdict | undefined) => !verdict ? "none" : Object.keys(verdict.wrong).length ? "wrong" : "ok";

export class Panel {
  readonly root = el("div", { className: "body" });
  /** 選んでいるフローの id */
  chosen: string | null = null;
  readonly #hooks: Hooks;
  readonly #folds = new Map<string, boolean>();

  constructor(hooks: Hooks) { this.#hooks = hooks; }
  choose(id: string) {
    this.chosen = id;
    const feature = this.#hooks.files.features.find(({ flows }) => flows.some((x) => x.id === id));
    if (feature) this.#folds.set(feature.id, true);
    this.draw();
    this.#hooks.chose();
    this.root.querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest" });
  }
  draw() {
    const { wrong } = this.#hooks.files;
    const features = shown(this.#hooks.files.features, this.#hooks.mode());
    this.root.replaceChildren(
      ...wrong ? [el("p", { className: "why broken" }, wrong)] : [],
      ...features.length || wrong ? features.map((feature) => this.#feature(feature)) : [el("p", { className: "quiet" }, "No flows yet. Write one in tests/*.e2e.ts.")]);
  }
  #feature({ id, title, flows }: Feature): HTMLElement {
    const good = flows.filter((flow) => stateOf(this.#hooks.verdict(flow.id)) === "ok").length;
    const tests = this.#hooks.mode() === "tests";
    const text = tests ? undefined : this.#hooks.files.docs[id];
    const doc = el("div", { className: "doc" });
    // markdown() が、要る物だけを escape して返す
    if (text) doc.innerHTML = markdown(text).join("");
    // 要件は長いので、見ているフローの機能だけを開いておく
    const root = el("details", { open: Boolean(flows.length || text) && (this.#folds.get(id) ?? (tests || flows.some((x) => x.id === this.chosen))) },
      el("summary", {}, el("span", { className: "mark" }, icon("feature"), icon("next")), el("b", {}, title), el("small", {}, tests ? `${good} / ${flows.length}` : "")),
      el("div", { className: "inside" }, ...text ? [doc] : [], ...flows.map((flow) => this.#flow(flow))));
    root.querySelector("summary")?.addEventListener("click", () => { this.#folds.set(id, !root.open); });
    return root;
  }
  #flow(flow: Flow) {
    const { verdict, running, mode } = this.#hooks;
    const chosen = this.chosen === flow.id;
    const state = running() === flow.id ? "running" : stateOf(verdict(flow.id));
    const [mark, name] = MARKS[state];
    const row = el("button", { type: "button", className: "item", onclick: () => this.choose(flow.id) },
      ...mode() === "tests" ? [el("span", { className: `state ${state}`, role: "img", ariaLabel: name }, ...mark ? [icon(mark)] : [])] : [], el("span", {}, flow.name));
    row.ariaPressed = String(chosen);
    const root = el("div", { className: "flow" }, row, ...chosen ? [el("ol", {}, ...wayTo(flow).map((scene, i) => this.#scene(scene, i, verdict(flow.id))))] : []);
    root.style.setProperty("--depth", String(flow.path.length - 1));
    return root;
  }
  #scene({ id, k, own, screen }: Scene, i: number, verdict: Verdict | undefined) {
    const why = own && this.#hooks.mode() === "tests" ? verdict?.wrong[k] : undefined;
    const row = el("button", { type: "button", className: `step${own ? "" : " old"}${screen.body ? "" : " todo"}`, onclick: () => this.#hooks.show(id) }, el("small", {}, String(i + 1)), el("span", {}, screen.title));
    if (id === this.#hooks.now()) row.ariaCurrent = "true";
    return el("li", {}, row, ...why ? [el("p", { className: "why" }, why)] : []);
  }
}

/** Tests では、流せる物だけを出す */
export const shown = (features: Feature[], mode: Mode): Feature[] => mode === "requirements" ? features
  : features.map((x) => ({ ...x, flows: x.flows.map((flow) => ({ ...flow, screens: flow.screens.slice(0, playable(flow)) })).filter(({ screens }) => screens.length) })).filter(({ flows }) => flows.length);
const playable = ({ screens }: Flow) => { const at = screens.findIndex(({ body }) => !body); return at < 0 ? screens.length : at; };
