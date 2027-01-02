// 俯瞰に出す、機能1つの枠を決める。フロー1本を1段にし、分けたフローは元の画面の右下から始める。
import { inTree, type Paper, specOf, wayTo } from "./flows.ts";
import type { Box, Feature, Frame, Note, Path, Verdict } from "./types.ts";

/** 画面に付いた note 1つ */
export interface Tag extends Note {
  /** 付けた要素。無ければ、画面そのものに付く */
  on?: { at: Path; box: Box };
}

export interface Tile {
  id: string;
  /** 前の画面 */
  before?: string;
  /** 前の画面で操作した所 */
  pressed: Path[];
  label: string;
  /** まだ無い画面 */
  todo: boolean;
  wrong?: string;
  size: Frame["size"];
  /** まだ流していなければ無い */
  frame?: Frame;
  notes: Tag[];
}
/** フロー1本の段 */
export interface Row {
  id: string;
  title: string;
  /** 機能の要件。いちばん上の段だけが持つ */
  spec?: Paper;
  notes: Note[];
  /** 始めの枠が、左から何番目か */
  column: number;
  tiles: Tile[];
}
export interface Board {
  rows: Row[];
  now: string | null;
}

export function boardOf(
  feature: Feature,
  frames: Map<string, Frame>,
  verdicts: Map<string, Verdict>,
  now: string | null,
  /** 決めた大きさ。無ければ、写した時の大きさ */
  chosen: Frame["size"] | null,
  /** 要件と note も出すか */
  said: boolean,
): Board {
  const rows = inTree(feature.flows).map((flow, i): Row => {
    const way = wayTo(flow);
    const column = way.length - flow.screens.length;
    return {
      id: flow.id,
      title: flow.name,
      ...(said && !i && { spec: specOf(feature) }),
      notes: said ? flow.notes : [],
      column,
      tiles: way.slice(column).map(({ id, k, screen }) => {
        const frame = screen.act ? frames.get(id) : undefined;
        return {
          id,
          before: way[column + k - 1]?.id,
          pressed: frame?.pressed ?? [],
          label: screen.title,
          todo: !screen.act,
          wrong: verdicts.get(flow.id)?.wrong[k],
          size: chosen ?? frame?.size ?? { w: innerWidth, h: innerHeight },
          frame,
          notes: said
            ? screen.notes.map((note, n) => {
                const on = frame?.notes[n];
                return { ...note, ...(on && { on }) };
              })
            : [],
        };
      }),
    };
  });
  return { rows, now };
}
