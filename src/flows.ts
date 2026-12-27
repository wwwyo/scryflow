// `describe` と `test` を集めて、機能・フロー・画面にする。
import type { Feature, Fixtures, Flow, Screen } from "./types.ts";

export interface Scene {
  id: string;
  /** このフローの画面か。分けた元の画面なら false */
  own: boolean;
  k: number;
  screen: Screen;
}
export const sceneId = (flow: Flow, k: number) => `${flow.id}#${k}`;
/** 始めから、そのフローの終わりまで */
export function wayTo(flow: Flow, until = flow.screens.length): Scene[] {
  const before = flow.from
    ? wayTo(flow.from.flow, flow.from.after).map((x) => ({ ...x, own: false }))
    : [];
  return [
    ...before,
    ...flow.screens
      .slice(0, until)
      .map((screen, k) => ({ id: sceneId(flow, k), own: true, k, screen })),
  ];
}
export const flowsOf = (features: Feature[]) =>
  features.flatMap(({ flows }) => flows);
/** 画面の id から、フローと何番目かを引く */
export function placeOf(features: Feature[], id: string | null) {
  for (const feature of features)
    for (const flow of feature.flows)
      for (const k of flow.screens.keys())
        if (sceneId(flow, k) === id) return { feature, flow, k };
  return null;
}
/** 機能からその画面までの名前 */
export const titlesTo = ({
  feature,
  flow,
  k,
}: NonNullable<ReturnType<typeof placeOf>>) => [
  feature.title,
  ...flow.path,
  flow.screens[k]?.title ?? "",
];

/** テストのファイルを読み込む間だけ、ここに集まる */
let features: Feature[] = [];
let feature: Feature | undefined;
let flow: Flow | undefined;

/** この後の `describe` が、どのファイルの物か */
export const file = (path: string, of: string) => {
  features.push({ id: path, title: "", of, flows: [] });
  feature = undefined;
  flow = undefined;
};
export function describe(title: string, body: () => void) {
  const outer = { feature, flow };
  const own = features.at(-1);
  if (!own) throw new Error("describe and test only work in a test file");
  if (!feature) {
    if (own.title)
      throw new Error(
        `${own.id}: use one top-level describe (the feature) per file`,
      );
    own.title = title;
    feature = own;
  } else {
    const path = [...(flow?.path ?? []), title];
    const id = `${own.id}/${path.join("/")}`;
    if (own.flows.some((x) => x.id === id))
      throw new Error(`${own.id}: “${title}” is defined twice`);
    if (flow && !flow.screens.length)
      throw new Error(
        `${own.id}: “${title}” needs a test above it to branch from`,
      );
    flow = {
      id,
      path,
      name: title,
      from: flow ? { flow, after: flow.screens.length } : null,
      screens: [],
    };
    own.flows.push(flow);
  }
  body();
  ({ feature, flow } = outer);
}
const add = (title: string, body: Screen["body"]) => {
  if (!flow)
    throw new Error(
      `${features.at(-1)?.id}: put “${title}” inside a flow (a describe in the feature)`,
    );
  flow.screens.push({ title, body });
};
export const test = Object.assign(
  (title: string, body: (fixtures: Fixtures) => Promise<void>) =>
    add(title, body),
  { todo: (title: string) => add(title, null) },
);

export function collected() {
  const all = features;
  features = [];
  return all;
}
