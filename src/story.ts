// 記録した状態から、俯瞰に出す枠と線を決める。小さな変化は次の線の操作にまとめ、前とほぼ同じ画面に戻ったら同じ枠とみなす。
import { differ } from "./grid.ts";
import type { Did, State } from "./types.ts";

export interface Shown {
  state: State;
  link: { from: string } & ({ kind: "step"; steps: Did[] } | { kind: "reply"; label: string }) | null;
}
export interface Story {
  shown: Shown[];
  /** その状態を代わりに見せている枠 */
  standing: Map<string, string>;
}

export function tell(states: State[], fineness: number): Story {
  const shown: Shown[] = [];
  const standing = new Map<string, string>();
  /** 枠から、まだ枠になっていない状態までの操作 */
  const since = new Map<string, Did[]>();
  for (const state of states) {
    const { id, link, change } = state;
    const from = link && standing.get(link.from);
    const steps = link?.kind === "step" ? [...since.get(link.from) ?? [], ...link.steps] : [];
    if (from && link.kind === "step" && change < fineness) {
      standing.set(id, from);
      since.set(id, steps);
      continue;
    }
    const twin = link?.kind === "reply" ? undefined : shown.find(({ state: other, link: way }) =>
      way?.kind !== "reply" && other.page === state.page && differ(other.grid, state.grid, state.size) < fineness);
    standing.set(id, twin?.state.id ?? id);
    if (twin) continue;
    shown.push({ state, link: from ? link.kind === "step" ? { kind: "step", from, steps } : { ...link, from } : null });
  }
  return { shown, standing };
}
