// `sf` で書いた物を、機能・フロー・画面にする。
import type * as Api from "../types/index.d.ts";
import { plain } from "./markdown.ts";
import type { Feature, Flow, Screen } from "./types.ts";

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

export interface Spec {
  /** ファイルの名前 */
  file: string;
  title: string;
  text: string;
}
export const specOf = ({ file, title, text }: Feature): Spec => ({
  file: file.replace(/^.*\//, ""),
  title,
  text,
});

/** `sf.flow` で書いた物。つなぐたびに新しい物を返すので、途中の物から何本でも作れる */
class FlowChain implements Api.Flow<string> {
  readonly name: string;
  readonly from: Point | null;
  readonly screens: readonly Screen[];
  constructor(name: string, from: Point | null, screens: readonly Screen[]) {
    this.name = name;
    this.from = from;
    this.screens = screens;
  }
  #add(screen: Screen) {
    if (this.screens.some(({ title }) => title === screen.title))
      throw new Error(
        `Flow “${this.name}” has two steps named “${screen.title}”. Rename one`,
      );
    return new FlowChain(this.name, this.from, [...this.screens, screen]);
  }
  step(title: string, { act, spec = {} }: Api.StepOptions) {
    const needs = Object.entries(spec).map(([text, element]) => ({
      text: plain(text),
      element,
    }));
    return this.#add({ title, act, needs });
  }
  todo(title: string) {
    return this.#add({ title, act: null, needs: [] });
  }
  at(title: string) {
    const k = this.screens.findIndex((x) => x.title === title);
    if (k < 0)
      throw new Error(
        `Flow “${this.name}” has no step “${title}”. It has ${this.screens.map((x) => `“${x.title}”`).join(", ") || "none"}`,
      );
    return new Point(this, k + 1);
  }
}
/** フローの、いくつ目の画面の後か */
class Point implements Api.Point {
  readonly flow: FlowChain;
  readonly after: number;
  constructor(flow: FlowChain, after: number) {
    this.flow = flow;
    this.after = after;
  }
}
class SpecSheet implements Api.Spec {
  readonly text: Api.Markdown;
  readonly flows: readonly FlowChain[];
  constructor(text: Api.Markdown, flows: readonly FlowChain[]) {
    this.text = text;
    this.flows = flows;
  }
}
export const spec = (
  text: Api.Markdown,
  { flows }: Api.SpecOptions,
): Api.Spec =>
  new SpecSheet(
    text,
    flows.map((flow) => {
      if (flow instanceof FlowChain) return flow;
      throw new Error("sf.spec takes only sf.flow values in flows");
    }),
  );
export const flow = (
  name: string,
  { from }: Api.FlowOptions = {},
): Api.Flow<never> => {
  if (from && !(from instanceof Point))
    throw new Error(`Flow “${name}”: from takes flow.at("a step")`);
  return new FlowChain(name, from ?? null, []);
};

/** 読み込んだ `*.flow.ts` 1つ。of は、中身が変わったかを見る印 */
export interface Source {
  path: string;
  of: string;
  /** export した物 */
  made: Record<string, unknown>;
}
/** 読み込んだファイルを、機能とフローにする */
export function featuresOf(sources: Source[], texts: Api.Markdown[]) {
  // 別のファイルの sf.flow は、書いてあるファイルの物として扱う
  const written = new Map<unknown, Source>();
  for (const source of sources)
    for (const made of Object.values(source.made)) {
      const first = written.get(made);
      if (made instanceof FlowChain && first && first !== source)
        throw new Error(
          `Flow “${made.name}” is exported from both ${first.path} and ${source.path}. Export it only where it is written`,
        );
      written.set(made, source);
    }
  const used = new Set<unknown>();
  const flowsIn = ({ flows }: SpecSheet, sheet: Source): Flow[] => {
    const made = new Map<FlowChain, Flow>();
    const flowOf = (chain: FlowChain): Flow => {
      const known = made.get(chain);
      if (known) return known;
      const { name, screens } = chain;
      const from = chain.from && {
        flow: flowOf(chain.from.flow),
        after: chain.from.after,
      };
      const { path: file, of } = written.get(chain) ?? sheet;
      if (!flows.includes(chain))
        throw new Error(
          `${sheet.path}: add flow “${name}” to flows of sf.spec. Another flow starts from it`,
        );
      const id = `${from?.flow.id ?? sheet.path}/${name}`;
      if ([...made.values()].some((x) => x.id === id))
        throw new Error(
          `${sheet.path}: two flows are named “${name}”. Rename one`,
        );
      const own: Flow = {
        id,
        file,
        // 始めの続きが替わっても、流し直す
        of: from ? `${from.flow.of}+${of}` : of,
        path: [...(from?.flow.path ?? []), name],
        name,
        from,
        screens: [...screens],
      };
      made.set(chain, own);
      used.add(chain);
      return own;
    };
    return flows.map(flowOf);
  };
  const feature = (text: Api.Markdown, id: string): Feature => {
    used.add(text);
    // 始めの `# ` が機能の名前になる
    const [, title = nameOf(text.path), rest = text.text] =
      text.text.trim().match(/^#\s+(.+)([^]*)$/) ?? [];
    return { id, file: text.path, title: title.trim(), text: rest, flows: [] };
  };
  const features = sources.flatMap((source) => {
    const sheets = Object.values(source.made).filter(
      (x) => x instanceof SpecSheet,
    );
    if (sheets.length > 1)
      throw new Error(`${source.path}: keep one sf.spec in a file`);
    return sheets.map((sheet) => ({
      ...feature(sheet.text, source.path),
      flows: flowsIn(sheet, source),
    }));
  });
  for (const { made, path } of sources) {
    const values = Object.values(made);
    if (!values.some((x) => x instanceof SpecSheet || x instanceof FlowChain))
      throw new Error(`${path}: export an sf.spec or an sf.flow`);
    for (const x of values)
      if (x instanceof FlowChain && !used.has(x))
        throw new Error(`${path}: add flow “${x.name}” to flows of an sf.spec`);
  }
  for (const text of texts)
    if (!used.has(text)) features.push(feature(text, text.path));
  // 要件だけを先に書いた機能も選べるよう、画面の無いフローを1本持たせる
  for (const { id, file, title, flows } of features)
    if (!flows.length)
      flows.push({
        id,
        file,
        of: "",
        name: title,
        path: [],
        from: null,
        screens: [],
      });
  return features.sort((a, b) => a.file.localeCompare(b.file));
}
const nameOf = (path: string) => path.replace(/^.*\/|\.md$/g, "");
