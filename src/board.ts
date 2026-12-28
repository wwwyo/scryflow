// 俯瞰に出す、フロー1本の枠を決める。
import { type Paper, wayTo } from "./flows.ts";
import type { Flow, Frame, Need, Path, Verdict } from "./types.ts";

export interface Tile {
  id: string;
  /** 前の画面で操作した所 */
  pressed: Path[];
  label: string;
  /** まだ無い画面 */
  todo: boolean;
  wrong?: string;
  size: Frame["size"];
  /** まだ流していなければ無い */
  frame?: Frame;
  /** この画面の要件と、それを満たす要素の場所 */
  needs: (Need & { at: Path | null })[];
}
export interface Board {
  title: string;
  /** フローの左に並べる要件 */
  pages: Paper[];
  tiles: Tile[];
  now: string | null;
}

export function boardOf(
  flow: Flow,
  frames: Map<string, Frame>,
  verdict: Verdict | undefined,
  now: string | null,
  /** 決めた大きさ。無ければ、写した時の大きさ */
  chosen: Frame["size"] | null,
  /** 要件。無ければ、画面の要件も出さない */
  pages?: Paper[],
): Board {
  return {
    title: flow.name,
    pages: pages ?? [],
    now,
    tiles: wayTo(flow).map(({ id, own, k, screen }) => {
      const frame = screen.act ? frames.get(id) : undefined;
      return {
        id,
        pressed: frame?.pressed ?? [],
        label: screen.title,
        todo: !screen.act,
        wrong: own ? verdict?.wrong[k] : undefined,
        size: chosen ?? frame?.size ?? { w: innerWidth, h: innerHeight },
        frame,
        needs: pages
          ? screen.needs.map((need, i) => ({
              ...need,
              at: frame?.needs[i] ?? null,
            }))
          : [],
      };
    }),
  };
}
