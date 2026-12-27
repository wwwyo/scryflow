// 左の欄。機能の一覧と、その要件。見せ方は proto（wwwyo/skills）にそろえる。Tests の間だけ、流した結果を付ける。
import "@ui-sdk/web/collapsible";
import "@ui-sdk/web/segmented-control";
import { html, nothing, type TemplateResult } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import type { Files } from "./design.ts";
import { wayTo, type Scene } from "./flows.ts";
import { markdown } from "./markdown.ts";
import { icon, scroll, tool, type IconName } from "./ui.ts";
import type { Feature, Flow, Mode, Verdict } from "./types.ts";

export interface Hooks {
  files: Files;
  mode: () => Mode;
  turn: (to: Mode) => void;
  fold: () => void;
  verdict: (id: string) => Verdict | undefined;
  /** 流しているフロー */
  running: () => string | null;
  /** 今開いている画面 */
  now: () => string | null;
  /** 俯瞰に移る。もう俯瞰なら何もしない */
  look: () => void;
  /** 俯瞰に移って、選んでいるフローか、id の画面を見せる */
  show: (id?: string) => void;
  /** 要件の文か、テストケースを押した。コメントを書く間だけ働く */
  about: (label: string, node: Element, state?: string) => void;
  /** フローを流す */
  run: (ids: string[]) => void;
  /** 描き直す */
  draw: () => void;
}

const MARKS: Record<
  "ok" | "wrong" | "none" | "running",
  [IconName | null, string]
> = {
  ok: ["check", "Passed"],
  wrong: ["close", "Failed"],
  none: [null, "Not run yet"],
  running: ["again", "Running"],
};
const stateOf = (verdict: Verdict | undefined) =>
  !verdict ? "none" : Object.keys(verdict.wrong).length ? "wrong" : "ok";

export class Panel {
  /** 選んでいるフローの id */
  chosen: string | null = null;
  /** 要件を開いている機能 */
  #spec: string | null = null;
  /** 一覧で下を開いた行 */
  readonly #opened = new Set<string>();
  readonly #hooks: Hooks;

  constructor(hooks: Hooks) {
    this.#hooks = hooks;
  }
  /** 見ている機能の題。欄を閉じている間も出す */
  get title() {
    return this.#hooks.files.features.find(({ flows }) =>
      flows.some(({ id }) => id === this.chosen),
    )?.title;
  }
  choose(id: string) {
    this.chosen = id;
    const feature = this.#hooks.files.features.find(({ flows }) =>
      flows.some((x) => x.id === id),
    );
    if (feature) this.#opened.add(feature.id);
    this.#open(id);
    // 要件を開いている間は、見ているフローの機能の要件にする
    if (this.#spec) this.#spec = feature?.id ?? null;
    this.#hooks.draw();
  }
  #visit(flow: string, screen?: string) {
    this.choose(flow);
    this.#hooks.show(screen);
  }
  /** 一覧の行を押した。Tests では、その行がテストケース */
  readonly #press =
    (label: string, flow: string, screen?: string) =>
    ({ currentTarget }: Event) => {
      this.#visit(flow, screen);
      const row =
        currentTarget instanceof Element && currentTarget.firstElementChild;
      if (row && this.#hooks.mode() === "tests")
        this.#hooks.about(label, row, screen);
    };
  /** 画面の一覧は、1本のフローだけ開く */
  #open(key: string) {
    const flows = this.#hooks.files.features.flatMap((x) =>
      x.flows.map(({ id }) => id),
    );
    if (flows.includes(key)) for (const id of flows) this.#opened.delete(id);
    this.#opened.add(key);
  }
  #turnTo(spec: string | null) {
    this.#spec = spec;
    this.#hooks.draw();
  }

  draw(): TemplateResult {
    const { files, mode, turn, fold } = this.#hooks;
    const features = shown(files.features, mode());
    const spec =
      mode() === "requirements"
        ? features.find(({ id }) => id === this.#spec && files.docs[id])
        : undefined;
    const hide = tool("panel", "Hide", fold, {
      key: "⌥R",
      expanded: true,
      side: "right",
    });
    if (spec)
      return html`<header>
          <ui-button @action=${() => this.#turnTo(null)}
            ><button type="button" class="up" aria-label="Back to features">
              ${icon("back")}<b>${spec.title}</b>
            </button></ui-button
          >${hide}
        </header>
        ${scroll("Requirements", html`<div class="prose turned" @click=${this.#asked}>${markdown(files.docs[spec.id] ?? "").map((part) => unsafeHTML(part))}</div>`)}`;
    return html`<header>
        <ui-segmented-control
          class="switch"
          aria-label="Mode"
          .value=${mode()}
          @valuechange=${(e: CustomEvent<{ value: unknown }>) => turn(e.detail.value === "tests" ? "tests" : "requirements")}
        >
          <ui-segmented-control-indicator></ui-segmented-control-indicator>
          <ui-segmented-control-item value="requirements"
            >Requirements</ui-segmented-control-item
          >
          <ui-segmented-control-item value="tests"
            >Tests</ui-segmented-control-item
          > </ui-segmented-control
        >${hide}
      </header>
      ${scroll(
        "Features",
        html` ${files.wrong ? html`<p class="why broken">${files.wrong}</p>` : nothing}
        ${features.length || files.wrong ? html`<nav class="list" aria-label="Features">${features.map((feature) => this.#feature(feature))}</nav>` : html`<p class="quiet">No flows yet. Write one in tests/*.e2e.ts.</p>`}`,
      )}`;
  }
  readonly #asked = (e: Event) => {
    const need =
      e.target instanceof Element ? e.target.closest("[data-need]") : null;
    if (need) this.#hooks.about(need.textContent.trim(), need);
  };
  /** 行と、その下に畳める物。先頭の icon を指すと矢印に替わる */
  #folds(
    key: string,
    name: string,
    mark: unknown,
    row: unknown,
    inside: unknown,
    on = false,
  ) {
    const line = (first: unknown) =>
      html`<div class="row ${on ? "on" : ""}">${first}${row}</div>`;
    if (inside === nothing)
      return line(html`<span class="mark">${mark}</span>`);
    return html`<ui-collapsible
      .open=${this.#opened.has(key)}
      @openchange=${(e: CustomEvent<{ value: boolean }>) => {
        e.stopPropagation();
        if (e.detail.value) this.#open(key);
        else this.#opened.delete(key);
        this.#hooks.draw();
      }}
      >${line(html`<ui-collapsible-trigger><button type="button" class="mark" aria-label=${name}>${mark}${icon("next")}</button></ui-collapsible-trigger>`)}<ui-collapsible-panel
        >${inside}</ui-collapsible-panel
      ></ui-collapsible
    >`;
  }
  #state(state: keyof typeof MARKS) {
    const [mark, name] = MARKS[state];
    return html`<span class="state ${state}" role="img" aria-label=${name}
      >${mark ? icon(mark) : nothing}</span
    >`;
  }
  #feature({ id, title, flows }: Feature) {
    const { files, mode, verdict } = this.#hooks;
    const tests = mode() === "tests";
    const wrong =
      tests && flows.some((flow) => stateOf(verdict(flow.id)) === "wrong");
    const [first] = flows;
    const here = flows.some((x) => x.id === this.chosen);
    const visit = () => {
      if (first) this.#visit(here ? (this.chosen ?? first.id) : first.id);
    };
    return this.#folds(
      id,
      `Flows: ${title}`,
      wrong ? this.#state("wrong") : icon("feature"),
      html` <ui-button .disabled=${!first} @action=${visit}
          ><button type="button" class="go feature ${here ? "here" : ""}">
            <span>${title}</span>
          </button></ui-button
        >
        ${
          tests
            ? tool(
                "run",
                "Run",
                () => {
                  visit();
                  this.#hooks.run(flows.map((x) => x.id));
                },
                { side: "right" },
              )
            : files.docs[id]
              ? tool(
                  "page",
                  "Requirements",
                  () => {
                    this.#spec = id;
                    if (here) {
                      this.#hooks.draw();
                      this.#hooks.look();
                    } else visit();
                  },
                  { side: "right" },
                )
              : nothing
        }`,
      first
        ? html`<ul aria-label=${title}>
            ${flows.map((flow) => html`<li>${this.#flow(flow)}</li>`)}
          </ul>`
        : nothing,
    );
  }
  #flow(flow: Flow) {
    const { verdict, running, mode } = this.#hooks;
    const state = running() === flow.id ? "running" : stateOf(verdict(flow.id));
    return this.#folds(
      flow.id,
      `Screens: ${flow.name}`,
      mode() === "tests" ? this.#state(state) : icon("flow"),
      html`<ui-button @action=${this.#press(flow.name, flow.id)}
        ><button
          type="button"
          class="go"
          aria-current=${this.chosen === flow.id ? "true" : nothing}
        >
          <span>${flow.name}</span>
        </button></ui-button
      >`,
      html`<ol aria-label=${flow.name}>
        ${wayTo(flow).map((scene, i) => this.#scene(flow.id, scene, i))}
      </ol>`,
      this.chosen === flow.id,
    );
  }
  #scene(flow: string, { id, k, own, screen }: Scene, i: number) {
    const why =
      own && this.#hooks.mode() === "tests"
        ? this.#hooks.verdict(flow)?.wrong[k]
        : undefined;
    return html`<li>
      <ui-button @action=${this.#press(screen.title, flow, id)}
        ><button
          type="button"
          class="go step ${own ? "" : "old"} ${screen.body ? "" : "todo"}"
          aria-current=${id === this.#hooks.now() ? "true" : nothing}
        >
          <small>${i + 1}</small><span>${screen.title}</span>
        </button></ui-button
      >${why ? html`<p class="why">${why}</p>` : nothing}
    </li>`;
  }
}

/** Tests では、流せる物だけを出す */
export const shown = (features: Feature[], mode: Mode): Feature[] =>
  mode === "requirements"
    ? features
    : features
        .map((x) => ({
          ...x,
          flows: x.flows
            .map((flow) => ({
              ...flow,
              screens: flow.screens.slice(0, playable(flow)),
            }))
            .filter(({ screens }) => screens.length),
        }))
        .filter(({ flows }) => flows.length);
const playable = ({ screens }: Flow) => {
  const at = screens.findIndex(({ body }) => !body);
  return at < 0 ? screens.length : at;
};
