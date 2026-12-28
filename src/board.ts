// 俯瞰に出す、フロー1本の枠を決める。
import { wayTo } from "./flows.ts";
import { needsOf } from "./markdown.ts";
import type { Spec } from "./spec.ts";
import type { Flow, Frame, Path, Verdict } from "./types.ts";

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
  /** この画面で満たす要件 */
  needs: { text: string; at: Path }[];
}
export interface Board {
  title: string;
  /** フローの左に並べる要件 */
  spec?: Spec;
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
  spec?: Spec,
): Board {
  const needs = spec && needsOf(spec.text);
  return {
    title: flow.name,
    ...(spec && { spec }),
    now,
    tiles: wayTo(flow).map(({ id, own, k, screen }) => {
      const frame = screen.body ? frames.get(id) : undefined;
      return {
        id,
        pressed: frame?.pressed ?? [],
        label: screen.title,
        todo: !screen.body,
        wrong: own ? verdict?.wrong[k] : undefined,
        size: chosen ?? frame?.size ?? { w: innerWidth, h: innerHeight },
        frame,
        needs: needs
          ? (frame?.meets ?? []).map(({ name, at }) => ({
              text: needs.get(name) ?? name,
              at,
            }))
          : [],
      };
    }),
  };
}
