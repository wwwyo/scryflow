// `sf` で書いた物を、機能・フロー・画面にする。
import type * as Api from "../../types/index.d.ts";
import type { Feature, Flow, Mode, Note, Screen } from "./types.ts";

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

/** 広げて読める文章1つ */
export interface Paper {
  /** 付けた名前、Markdown のファイル名、書いてある所の名前の順で選ぶ */
  name: string;
  /** Markdown の始めの `# ` */
  title?: string;
  text: string;
  /** Markdown の場所 */
  path?: string;
}
const baseOf = (path: string) => path.replace(/^.*\//, "");
/** 始めの `# ` を題にする */
const split = (text: string) => {
  const [, title, rest = text] = text.trim().match(/^#\s+(.+)([^]*)$/) ?? [];
  return { ...(title && { title: title.trim() }), text: rest };
};
/** note を広げて読む時の紙。at は、書いてある所の名前 */
export const paperOf = ({ name, path, text }: Note, at: string): Paper => ({
  name: name ?? (path ? baseOf(path) : at),
  ...split(text),
  ...(path && { path }),
});
/** 機能の要件。文が無ければ、無い */
export const specOf = ({ file, title, text }: Feature): Paper | undefined =>
  !text.trim()
    ? undefined
    : file.endsWith(".md")
      ? { name: baseOf(file), title, text, path: file }
      : { name: title, text };
/** 分けた元のすぐ下に、分けたフローを置く順。後ろで分けた物を先にすると、線が交わらない */
export function inTree(flows: Flow[], parent?: Flow): Flow[] {
  return flows
    .filter(({ from }) => from?.flow.id === parent?.id)
    .sort((a, b) => (b.from?.after ?? 0) - (a.from?.after ?? 0))
    .flatMap((flow) => [flow, ...inTree(flows, flow)]);
}

type Written = Exclude<Api.StepOptions["expect" | "note"], undefined>;
const isText = (x: Written): x is Api.Markdown =>
  typeof x === "object" && "path" in x && typeof x.path === "string";
const isNamed = (x: Written): x is Api.Named =>
  typeof x === "object" && "name" in x && typeof x.name === "string";
/** `expect` か `note` に書いた物を、書いた順に並べる */
const notesOf = (must: boolean, said: Written = []): Note[] => {
  if (Array.isArray(said)) return said.flatMap((x) => notesOf(must, x));
  if (typeof said === "string") return [{ must, text: said.trim() }];
  if (isNamed(said))
    return notesOf(must, said.text).map((x) => ({ ...x, name: said.name }));
  if (isText(said)) return [{ must, text: said.text, path: said.path }];
  return Object.entries(said).map(([text, check]) => ({ must, text, check }));
};
const writtenIn = ({
  expect,
  note,
}: Pick<Api.StepOptions, "expect" | "note">) => [
  ...notesOf(true, expect),
  ...notesOf(false, note),
];

/** `sf.flow` で書いた物。つなぐたびに新しい物を返すので、途中の物から何本でも作れる */
class FlowChain implements Api.Flow<string> {
  readonly name: string;
  readonly from: Point | null;
  readonly notes: Note[];
  readonly screens: readonly Screen[];
  constructor(
    name: string,
    from: Point | null,
    notes: Note[],
    screens: readonly Screen[],
  ) {
    this.name = name;
    this.from = from;
    this.notes = notes;
    this.screens = screens;
  }
  #add(screen: Screen) {
    if (this.screens.some(({ title }) => title === screen.title))
      throw new Error(
        `Flow “${this.name}” has two steps named “${screen.title}”. Rename one`,
      );
    return new FlowChain(this.name, this.from, this.notes, [
      ...this.screens,
      screen,
    ]);
  }
  step(title: string, { act, ...said }: Api.StepOptions) {
    return this.#add({ title, act, notes: writtenIn(said) });
  }
  todo(title: string, said: Api.TodoOptions = {}) {
    return this.#add({ title, act: null, notes: writtenIn(said) });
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
  readonly text: Api.Text;
  readonly flows: readonly FlowChain[];
  constructor(text: Api.Text, flows: readonly FlowChain[]) {
    this.text = text;
    this.flows = flows;
  }
}
export const spec = (text: Api.Text, { flows }: Api.SpecOptions): Api.Spec =>
  new SpecSheet(
    text,
    flows.map((flow) => {
      if (flow instanceof FlowChain) return flow;
      throw new Error("sf.spec takes only sf.flow values in flows");
    }),
  );
export const flow = (
  name: string,
  { from, note }: Api.FlowOptions = {},
): Api.Flow<never> => {
  if (from && !(from instanceof Point))
    throw new Error(`Flow “${name}”: from takes flow.at("a step")`);
  return new FlowChain(name, from ?? null, notesOf(false, note), []);
};

/** 読み込んだ `*.flow.ts` 1つ。of は、中身が変わったかを見る印 */
export interface Source {
  path: string;
  of: string;
  /** export した物 */
  made: Record<string, unknown>;
}
/** id は `/` でつなぐので、名前の中の `/` は別の字にする */
const idIn = (parent: string, name: string) =>
  `${parent}/${name.replace(/[%/]/g, encodeURIComponent)}`;
/** 読み込んだファイルを、機能とフローにする */
export function featuresOf(sources: Source[]) {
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
  const flowsIn = (
    { flows }: SpecSheet,
    sheet: Source,
    feature: string,
  ): Flow[] => {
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
      const id = idIn(from?.flow.id ?? feature, name);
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
        notes: chain.notes,
        screens: [...screens],
      };
      made.set(chain, own);
      used.add(chain);
      return own;
    };
    return flows.map(flowOf);
  };
  const feature = (text: Api.Text, id: string): Feature => {
    if (isNamed(text))
      return typeof text.text === "string"
        ? { id, file: id, title: text.name, text: text.text, flows: [] }
        : { ...feature(text.text, id), title: text.name };
    const [file, said] =
      typeof text === "string"
        ? [id, text.trim().replace(/^(?!#\s)/, "# ")]
        : [text.path, text.text];
    return { id, file, title: nameOf(file), ...split(said), flows: [] };
  };
  const features = sources.flatMap((source) => {
    const sheets = Object.values(source.made).filter(
      (x) => x instanceof SpecSheet,
    );
    const made = sheets.map((sheet) => {
      const one = feature(sheet.text, source.path);
      // 1つのファイルに何個も書いた時は、題で見分ける
      const id = sheets.length > 1 ? idIn(source.path, one.title) : source.path;
      return { ...one, id, flows: flowsIn(sheet, source, id) };
    });
    for (const [i, { id, title }] of made.entries())
      if (made.slice(0, i).some((x) => x.id === id))
        throw new Error(
          `${source.path}: two sf.spec are named “${title}”. Rename one`,
        );
    return made;
  });
  for (const { made, path } of sources) {
    const values = Object.values(made);
    if (!values.some((x) => x instanceof SpecSheet || x instanceof FlowChain))
      throw new Error(`${path}: export an sf.spec or an sf.flow`);
    for (const x of values)
      if (x instanceof FlowChain && !used.has(x))
        throw new Error(`${path}: add flow “${x.name}” to flows of an sf.spec`);
  }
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
        notes: [],
        screens: [],
      });
  return features.sort((a, b) => a.file.localeCompare(b.file));
}
const nameOf = (path: string) => path.replace(/^.*\/|\.md$/g, "");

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
              screens: flow.screens.slice(0, playable(flow, x.flows)),
            }))
            .filter(({ screens }) => screens.length),
        }))
        .filter(({ flows }) => flows.length);
/** 流せる画面の数。後ろか、分けた先に作った画面のある todo は、流せない理由を出すために残す */
const playable = ({ id, screens }: Flow, flows: Flow[]): number =>
  Math.max(
    screens.findLastIndex(({ act }) => act) + 1,
    ...flows.map((x) =>
      x.from?.flow.id === id && playable(x, flows) ? x.from.after : 0,
    ),
  );
