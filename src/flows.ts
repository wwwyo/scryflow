// ユーザーフローの並びを解く。分けたフローは、元のフローの枠から枝になる。
import type { Check, Feature, Flow, Frame, State, Step, Swap } from "./types.ts";

export interface Scene {
  id: string;
  /** フローの中の番号。0 は始まりの画面 */
  k: number;
  /** このフローの枠か。分けた元の枠なら false */
  own: boolean;
  step?: Step;
  sees: Check[];
}
/** 開く所から、そのフローの終わりまで */
export interface Way { open: string; swaps: Swap[]; scenes: Scene[]; /** 始まりの枠が、どの枠の返事だけを替えた物か */ instead?: string }

/** 分けた元が無い時や、元が輪になっている時は null */
export function wayTo(feature: Feature, name: string, after = Infinity, seen: string[] = []): Way | null {
  const flow = feature.flows.find((x) => x.name === name);
  if (!flow || seen.includes(name)) return null;
  const { start, swap, sees = [], steps } = flow;
  const before: Way | null = "open" in start ? { open: start.open, swaps: [], scenes: [] } : wayTo(feature, start.from, start.after, [...seen, name]);
  if (!before) return null;
  const scenes = before.scenes.map((x) => ({ ...x, own: false }));
  const first = "open" in start ? undefined : swap && scenes.pop();
  const scene = (k: number, step: Step | undefined, checks: Check[]): Scene => ({ id: `${feature.id}/${name}#${k}`, k, own: true, step, sees: checks });
  if ("open" in start || swap) scenes.push(scene(0, first?.step, sees));
  scenes.push(...steps.slice(0, after).map((step, i) => scene(i + 1, step, step.sees ?? [])));
  return { open: before.open, swaps: swap ? [...before.swaps, swap] : before.swaps, scenes, instead: first?.id };
}
export const isFlow = (id: string) => id.includes("#");
/** フローの枠の id から、どのフローの何番目かを引く */
export function placeOf(id: string) {
  const [, feature, flow, k] = id.match(/^([^/]+)\/(.*)#(\d+)$/s) ?? [];
  return feature && flow ? { feature, flow, k: Number(k) } : null;
}

export const said = (step: Step) => step.kind === "input" ? `${step.label}に「${step.value}」` : step.label;
export const same = (a: Step, b: Step) => a.kind === b.kind && a.at.join() === b.at.join() && said(a) === said(b);

/** その枠で同じ操作をした先に、もうある枠 */
export function onward(features: Feature[], states: State[], from: string, step: Step): string | undefined {
  for (const feature of features) for (const { name } of feature.flows) {
    const scenes = wayTo(feature, name)?.scenes ?? [];
    const at = scenes.findIndex(({ id }) => id === from);
    const next = at < 0 ? undefined : scenes[at + 1];
    if (next?.step && same(next.step, step)) return next.id;
  }
  return states.find(({ link }) => link?.kind === "step" && link.from === from && link.steps.length === 1 && link.steps[0] && same(link.steps[0], step))?.id;
}

/** まだフローになっていない操作のつながり */
export interface Trail { /** 枝が出ているフローの枠。無ければ、開いた所から */ base: string | null; root: Frame; steps: Step[]; swaps: (Swap | null)[]; ids: string[] }
export function trailOf(frames: Frame[], tip: string): Trail | null {
  const last = frames.find(({ id }) => id === tip);
  if (!last || isFlow(tip)) return null;
  const trail: Trail = { base: null, root: last, steps: [], swaps: [], ids: [] };
  for (let now: Frame | undefined = last; now;) {
    trail.ids.push(now.id);
    trail.root = now;
    const link: State["link"] = now.link;
    if (link?.kind === "step") trail.steps.unshift(...link.steps);
    if (link?.kind === "reply") trail.swaps.push(link.swap);
    if (link && isFlow(link.from)) { trail.base = link.from; return trail; }
    now = frames.find(({ id }) => id === link?.from);
  }
  // つながる元が消えていれば、ページを開いてからの操作で始める
  if (!trail.root.link) trail.steps.unshift(...trail.root.steps);
  return trail;
}
/** 続きを足せる所。まだ無い操作が残っていれば、その手前 */
export const endOf = ({ steps }: Flow) => { const todo = steps.findIndex(({ kind }) => kind === "todo"); return todo < 0 ? steps.length : todo; };
/** 操作を足す。まだ無い操作の所なら、その1つと入れ替える */
export function extended(flow: Flow, steps: Step[]): Flow {
  const at = endOf(flow);
  return { ...flow, steps: flow.steps.toSpliced(at, flow.steps[at] ? 1 : 0, ...steps.map((step, i) => ({ ...step, ...i === steps.length - 1 && flow.steps[at]?.sees && { sees: flow.steps[at].sees } }))) };
}
/** そのフローと、そこから分けたフロー全部 */
export const family = ({ flows }: Feature, name: string): string[] => {
  const all = [name];
  for (const each of all) all.push(...flows.filter(({ name: x, start }) => "from" in start && start.from === each && !all.includes(x)).map((x) => x.name));
  return all;
};
/** 分けたフローを、元のフローのすぐ下に置く */
export function tree({ flows }: Feature): { flow: Flow; depth: number }[] {
  const names = new Set(flows.map(({ name }) => name));
  const parent = ({ start }: Flow) => "from" in start && names.has(start.from) ? start.from : null;
  const under = (of: string | null, depth: number): { flow: Flow; depth: number }[] => depth > flows.length ? [] : flows.filter((x) => parent(x) === of).flatMap((flow) => [{ flow, depth }, ...under(flow.name, depth + 1)]);
  return under(null, 0);
}
