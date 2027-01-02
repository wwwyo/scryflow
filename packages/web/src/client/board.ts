import { inTree, type Paper, specOf, wayTo } from "./flows.ts";
import type { Box, Feature, Frame, Note, Path, Verdict } from "./types.ts";

export interface Tag extends Note {
  on?: { at: Path; box: Box };
}

export interface Tile {
  id: string;
  before?: string;
  pressed: Path[];
  label: string;
  todo: boolean;
  wrong?: string;
  size: Frame["size"];
  frame?: Frame;
  notes: Tag[];
}
export interface Row {
  id: string;
  title: string;
  spec?: Paper;
  notes: Note[];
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
  chosen: Frame["size"] | null,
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
