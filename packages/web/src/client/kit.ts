// CLI が Chrome 越しに呼ぶ口。`/__scryflow/cli` の頁に載り、UI は出さずにフローを流して結果を返す。
import {
  frameOf,
  type Box,
  type FlowResult,
  type Kit,
  type Look,
} from "../../../cli/src/kit.ts";
import { refOf } from "../../../cli/src/ref.ts";
import { loaded } from "./design.ts";
import { find } from "./dom.ts";
import { sceneId, wayTo } from "./flows.ts";
import { all } from "./locate.ts";
import { realFetch } from "./page.ts";
import { PATH } from "./path.ts";
import { run, type Stage } from "./run.ts";
import { SIZES } from "./settings.ts";
import { marks } from "./store.ts";
import { wear } from "./theme.ts";
import type { Design, Feature, SizeName } from "./types.ts";

declare global {
  interface Window {
    scryflowKit?: Kit;
  }
}

export function kit() {
  let read: Promise<Feature[]> | undefined;
  const features = () =>
    (read ??= realFetch(`${PATH}/design`).then(async (answer) => {
      const { specs }: Design = await answer.json();
      return loaded(specs);
    }));
  const named = async () =>
    (await features()).flatMap((feature) =>
      feature.flows
        // 要件だけの機能は、画面の無いフローを1つ持つ
        .filter(({ screens }) => screens.length)
        .map((flow) => ({ flow, names: [feature.title, ...flow.path] })),
    );
  const sized = (size: Look["size"]) =>
    (Object.hasOwn(SIZES, size) ? SIZES[size as SizeName] : frameOf(size)) ??
    SIZES.desktop;
  const worn = ({ theme }: Parameters<Kit["run"]>[1]) => {
    // 流す iframe は、この印を読んで theme を決める
    marks.set("theme", theme);
    wear(theme);
  };
  const boxOf = (node: Element, within?: Box): Box => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return { x: x + (within?.x ?? 0), y: y + (within?.y ?? 0), width, height };
  };
  let held: Stage | undefined;
  window.scryflowKit = {
    hold: async (ref, look) => {
      held?.close();
      held = undefined;
      const found = (await named()).flatMap(({ flow, names }) =>
        flow.screens.flatMap(({ title }, k) =>
          refOf([...names, title]) === ref ? { flow, k } : [],
        ),
      )[0];
      if (!found) throw new Error(`No screen ${ref}`);
      const { flow, k } = found;
      if (!flow.screens[k]?.act) throw new Error(`${ref} isn’t built yet`);
      worn(look);
      const ran = new Set<string>();
      const stages: Stage[] = [];
      const wrong = await run(
        document.body,
        wayTo(flow, k + 1),
        sized(look.size),
        true,
        async () => {},
        async (id) => {
          ran.add(id);
        },
        (stage) => stages.push(stage),
      );
      const [stage] = stages;
      const why = wrong[k];
      if (stage && ran.has(sceneId(flow, k))) {
        held = stage;
        return { box: boxOf(stage.seat), ...(why !== undefined && { why }) };
      }
      stage?.close();
      const [[at, first] = []] = Object.entries(wrong);
      throw new Error(
        `Didn’t reach ${ref}. ${flow.screens[Number(at)]?.title ?? ""}: ${first ?? "the app didn’t open"}`,
      );
    },
    locate: async ({ at, locator }) => {
      const doc = held?.seat.contentDocument;
      if (!held || !doc) throw new Error("Hold a screen first");
      const [one, more] = locator ? all(locator, doc) : [];
      const node = one && !more ? one : find(at, doc);
      if (!node?.checkVisibility({ visibilityProperty: true })) return null;
      node.scrollIntoView({ block: "center", inline: "center" });
      return boxOf(node, boxOf(held.seat));
    },
    flows: async () =>
      (await named()).map(({ flow, names }) => ({
        ref: refOf(names),
        file: flow.file,
        screens: flow.screens.map(({ title }) => refOf([...names, title])),
      })),
    run: async (ref, { size, theme }): Promise<FlowResult> => {
      const found = (await named()).find(({ names }) => refOf(names) === ref);
      if (!found) throw new Error(`No flow ${ref}`);
      const { flow, names } = found;
      worn({ size, theme });
      const ran = new Set<string>();
      const wrong = await run(
        document.body,
        wayTo(flow),
        sized(size),
        true,
        async () => {},
        async (id) => {
          ran.add(id);
        },
      );
      return {
        ref,
        file: flow.file,
        status: Object.keys(wrong).length ? "failed" : "passed",
        screens: flow.screens.map(({ title, act }, k) => {
          const why = wrong[k];
          return {
            ref: refOf([...names, title]),
            ...(why !== undefined
              ? { status: "failed", why }
              : !act
                ? { status: "todo" }
                : { status: ran.has(sceneId(flow, k)) ? "passed" : "skipped" }),
          };
        }),
      };
    },
  };
}
