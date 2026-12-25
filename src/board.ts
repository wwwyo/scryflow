// 俯瞰に並べる枠を決める。機能ごとにまとめ、フローの画面を順に置く。
import { sceneId, wayTo } from "./flows.ts";
import type { Feature, Frame, Path, Verdict } from "./types.ts";

export interface Tile {
  id: string;
  block: string;
  /** 前の画面 */
  from: string | null;
  /** 前の画面で操作した所 */
  pressed: Path[];
  /** フローの始めの画面に出す、フローの名前 */
  head?: string;
  label: string;
  /** まだ無い画面 */
  todo: boolean;
  wrong?: string;
  size: Frame["size"];
  /** まだ流していなければ無い */
  frame?: Frame;
}
export interface Board { blocks: { id: string; title: string }[]; tiles: Tile[]; now: string | null }

export function boardOf(features: Feature[], frames: Map<string, Frame>, verdicts: Map<string, Verdict>, now: string | null, size: Frame["size"]): Board {
  const tiles = features.flatMap((feature) => feature.flows.flatMap((flow) => flow.screens.map((screen, k): Tile => {
    const id = sceneId(flow, k);
    const frame = screen.body ? frames.get(id) : undefined;
    return {
      id, block: feature.id, from: wayTo(flow, k + 1).at(-2)?.id ?? null, pressed: frame?.pressed ?? [], head: k ? undefined : flow.name, label: screen.title,
      todo: !screen.body, wrong: verdicts.get(flow.id)?.wrong[k], size: frame?.size ?? size, frame,
    };
  })));
  return { blocks: features.flatMap(({ id, title, flows }) => flows.length ? [{ id, title }] : []), tiles, now };
}
