import "@ui-sdk/web/collapsible";
import "@ui-sdk/web/segmented-control";
import { html, nothing, type TemplateResult } from "lit";
import type { Files } from "./design.ts";
import { textOf } from "./dom.ts";
import { type Paper, type Scene, shown, wayTo } from "./flows.ts";
import { noteOf, type Said, sheetOf } from "./spec.ts";
import { icon, scroll, tool, type IconName } from "./ui.ts";
import type { Feature, Flow, Mode, Verdict } from "./types.ts";

export interface Hooks {
  files: Files;
  mode: () => Mode;
  turn: (to: Mode) => void;
  fold: () => void;
  verdict: (id: string) => Verdict | undefined;
  running: () => string | null;
  now: () => string | null;
  show: (id?: string) => void;
  spec: () => { notes: Said[]; page?: Paper };
  about: (label: string, node: Element, state?: string) => void;
  run: (ids: string[]) => void;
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
  feature: string | null = null;
  flow: string | null = null;
  readonly #opened = new Set<string>();
  readonly #hooks: Hooks;

  constructor(hooks: Hooks) {
    this.#hooks = hooks;
  }
  get title() {
    return this.#hooks.files.features.find(({ id }) => id === this.feature)
      ?.title;
  }
  choose(id: string) {
    const feature = this.#hooks.files.features.find(
      (x) => x.id === id || x.flows.some((flow) => flow.id === id),
    );
    this.feature = feature?.id ?? null;
    this.flow = feature && feature.id !== id ? id : null;
    if (this.feature) this.#opened.add(this.feature);
    if (this.flow) this.#opened.add(this.flow);
    this.#hooks.draw();
  }
  #visit(flow: string, screen = flow) {
    this.choose(flow);
    this.#hooks.show(screen);
  }
  readonly #press =
    (label: string, flow: string, screen?: string) =>
    ({ currentTarget }: Event) => {
      this.#visit(flow, screen);
      const row =
        currentTarget instanceof Element && currentTarget.firstElementChild;
      if (row && this.#hooks.mode() === "tests")
        this.#hooks.about(label, row, screen);
    };
  draw(): TemplateResult {
    const { files, mode, turn, fold } = this.#hooks;
    const { notes, page } = this.#hooks.spec();
    const features = shown(files.features, mode());
    const hide = tool("panel", "Hide", fold, {
      key: "⌥R",
      expanded: true,
      side: "right",
    });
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
        ${features.length || files.wrong ? html`<nav class="list" aria-label="Features">${features.map((feature) => this.#feature(feature))}</nav>` : html`<p class="quiet">No flows yet. Write one in a file that matches ${files.include.join(", ")}.</p>`}`,
      )}${notes.length || page ? scroll("Spec", html`${notes.map((said) => html`<div @click=${this.#asked(said.screen)}>${noteOf(said)}</div>`)}${page ? html`<div @click=${this.#asked()}>${sheetOf(page)}</div>` : nothing}`, "beside") : nothing}`;
  }
  readonly #asked = (screen?: string) => (e: Event) => {
    const said =
      e.target instanceof Element
        ? e.target.closest(".prose li, .prose tr, .prose > *")
        : null;
    if (said) this.#hooks.about(textOf(said), said, screen);
  };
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
        if (e.detail.value) this.#opened.add(key);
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
    const { mode, verdict } = this.#hooks;
    const tests = mode() === "tests";
    const wrong =
      tests && flows.some((flow) => stateOf(verdict(flow.id)) === "wrong");
    const here = this.feature === id;
    const visit = () => {
      this.choose(id);
      this.#hooks.show();
    };
    return this.#folds(
      id,
      `Flows: ${title}`,
      wrong ? this.#state("wrong") : icon("feature"),
      html` <ui-button @action=${visit}
          ><button
            type="button"
            class="go ${here ? "here" : ""}"
            aria-current=${here && !this.flow ? "true" : nothing}
          >
            <span>${title}</span>
          </button></ui-button
        >
        ${
          tests
            ? tool(
                "run",
                `Run ${title}`,
                () => {
                  visit();
                  this.#hooks.run(flows.map((x) => x.id));
                },
                { side: "right" },
              )
            : nothing
        }`,
      flows.some((flow) => wayTo(flow).length)
        ? html`<ul aria-label=${title}>
            ${flows.map((flow) => html`<li>${this.#flow(flow)}</li>`)}
          </ul>`
        : nothing,
      here && !this.flow,
    );
  }
  #flow(flow: Flow) {
    const { verdict, running, mode } = this.#hooks;
    const built = flow.screens.some(({ act }) => act);
    const state =
      running() === flow.id
        ? "running"
        : stateOf(built ? verdict(flow.id) : undefined);
    return this.#folds(
      flow.id,
      `Screens: ${flow.name}`,
      mode() === "tests" ? this.#state(state) : icon("flow"),
      html`<ui-button @action=${this.#press(flow.name, flow.id)}
        ><button
          type="button"
          class="go"
          aria-current=${this.flow === flow.id ? "true" : nothing}
        >
          <span>${flow.name}</span>
        </button></ui-button
      >`,
      html`<ol aria-label=${flow.name}>
        ${wayTo(flow).map((scene, i) => this.#scene(flow.id, scene, i))}
      </ol>`,
      this.flow === flow.id,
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
          class="go step ${own ? "" : "old"} ${screen.act ? "" : "todo"}"
          aria-current=${id === this.#hooks.now() ? "true" : nothing}
        >
          <small>${i + 1}</small><span>${screen.title}</span>
        </button></ui-button
      >${why ? html`<p class="why">${why}</p>` : nothing}
    </li>`;
  }
}
