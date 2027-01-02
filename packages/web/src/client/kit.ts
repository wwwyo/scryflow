// CLI が Chrome 越しに呼ぶ口。`/__scryflow/cli` の頁に載り、UI は出さずにフローを流して結果を返す。
import type { FlowResult, Kit } from "../../../cli/src/kit.ts";
import { refOf } from "../../../cli/src/ref.ts";
import { loaded } from "./design.ts";
import { sceneId, wayTo } from "./flows.ts";
import { realFetch } from "./page.ts";
import { PATH } from "./path.ts";
import { run } from "./run.ts";
import { SIZES } from "./settings.ts";
import { marks } from "./store.ts";
import { wear } from "./theme.ts";
import type { Design, Feature } from "./types.ts";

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
  window.scryflowKit = {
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
      // 流す iframe は、この印を読んで theme を決める
      marks.set("theme", theme);
      wear(theme);
      const ran = new Set<string>();
      const wrong = await run(
        document.body,
        wayTo(flow),
        SIZES[size],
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
