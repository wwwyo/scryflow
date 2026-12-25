// 俯瞰に並べる枠を決める。機能ごとにまとめ、フローの枠と、まだフローになっていない操作の枠を同じ図に置く。
import { isFlow, placeOf, said, trailOf, wayTo } from "./flows.ts";
import type { Feature, Frame, Path, State, Verdict } from "./types.ts";

export interface Tile {
  id: string;
  block: string;
  /** 前の枠 */
  from: string | null;
  /** 前の枠の返事だけを替えた物 */
  reply: boolean;
  /** 前の枠で操作した所 */
  at: Path | null;
  /** フローの始めの枠に出す、フローの名前 */
  head?: string;
  label: string;
  kind: "flow" | "todo" | "draft";
  wrong?: string;
  size: State["size"];
  /** まだ流していなければ無い */
  frame?: Frame;
}
export interface Board { blocks: { id: string; title: string }[]; tiles: Tile[]; now: string | null }

const LOOSE = "まだフローになっていない操作";

export function boardOf(features: Feature[], frames: Frame[], verdicts: Verdict[], now: string | null, size: State["size"]): Board {
  const shot = new Map(frames.map((x) => [x.id, x]));
  const tiles = features.flatMap((feature) => feature.flows.flatMap((flow): Tile[] => {
    const way = wayTo(feature, flow.name);
    const verdict = verdicts.find(({ id }) => id === `${feature.id}/${flow.name}`);
    const own = way?.scenes.filter((x) => x.own) ?? [];
    return own.map(({ id, k, step }, i) => {
      const reply = k === 0 && way?.instead !== undefined;
      const frame = step?.kind === "todo" ? undefined : shot.get(id);
      return {
        id, block: feature.id, reply, frame, size: frame?.size ?? size,
        from: reply ? way.instead ?? null : way?.scenes[way.scenes.findIndex((x) => x.id === id) - 1]?.id ?? null,
        at: reply ? null : step?.at ?? null, head: i ? undefined : flow.name, label: step && !reply ? said(step) : reply ? flow.name : "開く",
        kind: step?.kind === "todo" ? "todo" : "flow", wrong: verdict?.wrong[k] ?? (verdict?.stopped?.at === k && !verdict.stopped.todo ? verdict.stopped.why : undefined),
      };
    });
  }));
  const known = new Set(tiles.map(({ id }) => id));
  const drafts = frames.filter(({ id }) => !isFlow(id));
  for (const { id } of drafts) known.add(id);
  // 開いただけで何もしていない所は出さない
  const shown = drafts.filter(({ id, link }) => id === now || link && known.has(link.from) || drafts.some((x) => x.link?.from === id));
  const loose: Tile[] = shown.map((frame) => {
    const { id, link, size: own, title } = frame;
    const base = trailOf(frames, id)?.base;
    const steps = link?.kind === "step" ? link.steps : [];
    return {
      id, block: (base && known.has(base) && placeOf(base)?.feature) || LOOSE, from: link && known.has(link.from) ? link.from : null, reply: link?.kind === "reply",
      at: steps.at(-1)?.at ?? null, label: !link ? title : link.kind === "reply" ? link.label : steps.map(said).join(" → "), kind: "draft", size: own, frame,
    };
  });
  const all = [...tiles, ...loose];
  return { blocks: [...features.map(({ id, title }) => ({ id, title })), { id: LOOSE, title: LOOSE }].filter(({ id }) => all.some((x) => x.block === id)), tiles: all, now };
}
