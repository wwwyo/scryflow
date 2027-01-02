// 左の欄。機能の一覧。見せ方は proto（wwwyo/skills）にそろえる。Tests の間だけ、流した結果を付ける。
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@scryflow/ui/collapsible";
import { Button } from "@scryflow/ui/button";
import { Glass } from "@scryflow/ui/glass";
import { ScrollArea } from "@scryflow/ui/scroll-area";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@scryflow/ui/segmented-control";
import type {
  CSSProperties,
  MouseEvent,
  PointerEvent as Pressed,
  ReactNode,
} from "react";
import type { Files } from "./design.ts";
import { textOf } from "./dom.ts";
import { type Paper, type Scene, shown, wayTo } from "./flows.ts";
import { Icon, Tool } from "./react.tsx";
import type { Said } from "./spec.ts";
import { Note, Sheet } from "./spec.tsx";
import type { IconName } from "./ui.ts";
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
  /** 俯瞰に移って、選んでいる機能の全部か、id のフローか画面を見せる */
  show: (id?: string) => void;
  /** 画面を開いている間、一覧の下に出す note と要件 */
  spec: () => { notes: Said[]; page?: Paper };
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

/** 左の欄で選んでいる物 */
export class Panel {
  /** 俯瞰に出す機能の id */
  feature: string | null = null;
  /** その中で選んだフローの id。無ければ、機能の全部を見ている */
  flow: string | null = null;
  /** 一覧で下を開いた行 */
  readonly opened = new Set<string>();
  readonly hooks: Hooks;

  constructor(hooks: Hooks) {
    this.hooks = hooks;
  }
  /** 見ている機能の題。欄を閉じている間も出す */
  get title() {
    return this.hooks.files.features.find(({ id }) => id === this.feature)
      ?.title;
  }
  /** 機能かフローを選ぶ */
  choose(id: string) {
    const feature = this.hooks.files.features.find(
      (x) => x.id === id || x.flows.some((flow) => flow.id === id),
    );
    this.feature = feature?.id ?? null;
    this.flow = feature && feature.id !== id ? id : null;
    if (this.feature) this.opened.add(this.feature);
    if (this.flow) this.opened.add(this.flow);
    this.hooks.draw();
  }
  /** 一覧の行を押した。Tests では、その行がテストケース */
  press(label: string, flow: string, screen?: string) {
    return ({ currentTarget }: MouseEvent) => {
      this.choose(flow);
      this.hooks.show(screen ?? flow);
      if (this.hooks.mode() === "tests")
        this.hooks.about(label, currentTarget, screen);
    };
  }
}

const State = ({ state }: { state: keyof typeof MARKS }) => {
  const [mark, name] = MARKS[state];
  return (
    <span className={`state ${state}`} role="img" aria-label={name}>
      {mark ? <Icon name={mark} /> : null}
    </span>
  );
};

/** 行と、その下に畳める物。先頭の icon を指すと矢印に替わる */
function Folds({
  panel,
  id,
  name,
  mark,
  on = false,
  inside,
  children,
}: {
  panel: Panel;
  id: string;
  name: string;
  mark: ReactNode;
  on?: boolean;
  inside?: ReactNode;
  children: ReactNode;
}) {
  const line = (first: ReactNode) => (
    <div className={on ? "row on" : "row"}>
      {first}
      {children}
    </div>
  );
  if (!inside) return line(<span className="mark">{mark}</span>);
  return (
    <Collapsible
      open={panel.opened.has(id)}
      onOpenChange={(open) => {
        if (open) panel.opened.add(id);
        else panel.opened.delete(id);
        panel.hooks.draw();
      }}
    >
      {line(
        <CollapsibleTrigger
          render={<button type="button" className="mark" aria-label={name} />}
        >
          {mark}
          <Icon name="next" />
        </CollapsibleTrigger>,
      )}
      <CollapsiblePanel>{inside}</CollapsiblePanel>
    </Collapsible>
  );
}

function SceneRow({
  panel,
  flow,
  scene: { id, k, own, screen },
  i,
}: {
  panel: Panel;
  flow: string;
  scene: Scene;
  i: number;
}) {
  const { hooks } = panel;
  const why =
    own && hooks.mode() === "tests" ? hooks.verdict(flow)?.wrong[k] : undefined;
  return (
    <li>
      <button
        type="button"
        className={`go step ${own ? "" : "old"} ${screen.act ? "" : "todo"}`}
        aria-current={id === hooks.now() ? "true" : undefined}
        onClick={panel.press(screen.title, flow, id)}
      >
        <small>{i + 1}</small>
        <span>{screen.title}</span>
      </button>
      {why ? <p className="why">{why}</p> : null}
    </li>
  );
}

function FlowRow({ panel, flow }: { panel: Panel; flow: Flow }) {
  const { verdict, running, mode } = panel.hooks;
  const built = flow.screens.some(({ act }) => act);
  const state =
    running() === flow.id
      ? "running"
      : stateOf(built ? verdict(flow.id) : undefined);
  return (
    <Folds
      panel={panel}
      id={flow.id}
      name={`Screens: ${flow.name}`}
      mark={mode() === "tests" ? <State state={state} /> : <Icon name="flow" />}
      on={panel.flow === flow.id}
      inside={
        <ol aria-label={flow.name}>
          {wayTo(flow).map((scene, i) => (
            <SceneRow
              key={scene.id}
              panel={panel}
              flow={flow.id}
              scene={scene}
              i={i}
            />
          ))}
        </ol>
      }
    >
      <button
        type="button"
        className="go"
        aria-current={panel.flow === flow.id ? "true" : undefined}
        onClick={panel.press(flow.name, flow.id)}
      >
        <span>{flow.name}</span>
      </button>
    </Folds>
  );
}

function FeatureRow({
  panel,
  feature: { id, title, flows },
}: {
  panel: Panel;
  feature: Feature;
}) {
  const { mode, verdict, show, run } = panel.hooks;
  const tests = mode() === "tests";
  const wrong =
    tests && flows.some((flow) => stateOf(verdict(flow.id)) === "wrong");
  const here = panel.feature === id;
  const visit = () => {
    panel.choose(id);
    show();
  };
  return (
    <Folds
      panel={panel}
      id={id}
      name={`Flows: ${title}`}
      mark={wrong ? <State state="wrong" /> : <Icon name="feature" />}
      on={here && !panel.flow}
      inside={
        flows.some((flow) => wayTo(flow).length) ? (
          <ul aria-label={title}>
            {flows.map((flow) => (
              <li key={flow.id}>
                <FlowRow panel={panel} flow={flow} />
              </li>
            ))}
          </ul>
        ) : null
      }
    >
      <button
        type="button"
        className={here ? "go here" : "go"}
        aria-current={here && !panel.flow ? "true" : undefined}
        onClick={visit}
      >
        <span>{title}</span>
      </button>
      {tests ? (
        <Tool
          name="run"
          label={`Run ${title}`}
          side="right"
          className="text-[var(--lq-text-dim)]"
          go={() => {
            visit();
            run(flows.map((x) => x.id));
          }}
        />
      ) : null}
    </Folds>
  );
}

/** 開いた欄の中身 */
function Opened({ panel }: { panel: Panel }) {
  const { files, mode, turn, fold, spec, about } = panel.hooks;
  const { notes, page } = spec();
  const features = shown(files.features, mode());
  const asked = (screen?: string) => (e: MouseEvent) => {
    const said =
      e.target instanceof Element
        ? e.target.closest(".prose li, .prose tr, .prose > *")
        : null;
    if (said) about(textOf(said), said, screen);
  };
  return (
    <>
      <header className="flex flex-none items-center gap-1 p-2">
        <SegmentedControl
          aria-label="Mode"
          value={mode()}
          onValueChange={(to) =>
            turn(to === "tests" ? "tests" : "requirements")
          }
        >
          <SegmentedControlItem value="requirements">
            Requirements
          </SegmentedControlItem>
          <SegmentedControlItem value="tests">Tests</SegmentedControlItem>
        </SegmentedControl>
        <Tool
          name="panel"
          label="Hide"
          hint="⌥R"
          side="right"
          aria-expanded
          go={fold}
        />
      </header>
      <ScrollArea
        label="Features"
        contentClassName="body"
        className={notes.length || page ? "max-h-1/2 flex-[0_1_auto]" : ""}
      >
        {files.wrong ? <p className="why broken">{files.wrong}</p> : null}
        {features.length || files.wrong ? (
          <nav className="list" aria-label="Features">
            {features.map((feature) => (
              <FeatureRow key={feature.id} panel={panel} feature={feature} />
            ))}
          </nav>
        ) : (
          <p className="quiet">
            No flows yet. Write one in a file that matches{" "}
            {files.include.join(", ")}.
          </p>
        )}
      </ScrollArea>
      {notes.length || page ? (
        <ScrollArea
          label="Spec"
          contentClassName="body beside"
          className="border-t border-[color-mix(in_srgb,var(--lq-text)_12%,transparent)]"
        >
          {notes.map((said, i) => (
            <div key={i} className="said" onClick={asked(said.screen)}>
              <Note said={said} />
            </div>
          ))}
          {page ? (
            <div onClick={asked()}>
              <Sheet page={page} />
            </div>
          ) : null}
        </ScrollArea>
      ) : null}
    </>
  );
}

export interface Side {
  panel: Panel;
  open: boolean;
  width: number;
  /** 幅の下限と上限 */
  least: number;
  most: number;
  widen: (to: number) => void;
}

/** 欄の右端。引くと幅が変わる */
function Edge({ width, least, most, widen }: Side) {
  const drag = (e: Pressed<HTMLDivElement>) => {
    if (e.button) return;
    const { currentTarget: handle, clientX, pointerId } = e;
    handle.setPointerCapture(pointerId);
    const held = new AbortController();
    const { signal } = held;
    handle.addEventListener(
      "pointermove",
      (to) => {
        if (to instanceof PointerEvent) widen(width + to.clientX - clientX);
      },
      { signal },
    );
    handle.addEventListener("lostpointercapture", () => held.abort(), {
      signal,
    });
  };
  return (
    <div
      className="edge"
      role="separator"
      tabIndex={0}
      aria-label="Panel width"
      aria-orientation="vertical"
      aria-valuemin={least}
      aria-valuemax={Math.round(most)}
      aria-valuenow={Math.round(width)}
      onPointerDown={drag}
      onDoubleClick={() => widen(304)}
      onKeyDown={(e) => {
        const by = { ArrowLeft: -16, ArrowRight: 16 }[e.key];
        if (by) widen(width + by);
      }}
    />
  );
}

/** 左の欄。閉じている間は、開く道具と、見ている機能の題だけを出す */
export function Side(side: Side) {
  const { panel, open, width } = side;
  const { fold } = panel.hooks;
  if (open)
    // 読む物を載せる面で、幅も変わる。屈折の絵を作り直さない frost にする
    return (
      <Glass
        role="complementary"
        aria-label="Flows"
        material="frost"
        frost={1}
        radius={16}
        className="side open"
        style={{ "--side": `${width}px` } as CSSProperties}
        contentClassName="flex min-h-0 flex-1 flex-col lq-nest [--lq-inset:8px] [--lq-item-h:32px]"
      >
        <Opened panel={panel} />
        <Edge {...side} />
      </Glass>
    );
  return (
    <Glass
      role="complementary"
      aria-label="Flows"
      radius={20}
      blur={1}
      refraction={60}
      bezel={14}
      className="side"
      contentClassName="flex min-w-0 items-center lq-nest [--lq-inset:4px] [--lq-item-h:32px]"
    >
      <Tool
        name="panel"
        label="Flows"
        hint="⌥R"
        side="right"
        aria-expanded={false}
        go={fold}
      />
      {panel.title ? (
        <Button
          variant="ghost"
          size="sm"
          className="block min-h-8 shrink overflow-hidden rounded-full py-0 pr-3 pl-1 text-[14px] font-semibold text-ellipsis"
          onClick={fold}
        >
          {panel.title}
        </Button>
      ) : null}
    </Glass>
  );
}
