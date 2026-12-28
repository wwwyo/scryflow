// 画面の大きさを決めた時に、アプリの本物を入れる iframe。ブラウザの窓の大きさは script から変えられない。
import { gridOf, differ } from "./grid.ts";
import { Page } from "./page.ts";
import { scrolled } from "./snapshot.ts";
import { wear } from "./theme.ts";
import type { Frame } from "./types.ts";

/** これより小さい違い（時刻の字など）は、同じ画面とみなす */
const SAME = 0.003;
export const alike = ({ grid, size }: Frame) =>
  differ(grid, gridOf(), size) < SAME;

/** iframe に付けて、中に渡す物。ページを移っても残る */
export interface Task {
  /** この画面に戻してから見せる。1回だけ使う */
  restore?: Frame | undefined;
  keyed(e: KeyboardEvent): void;
  /** 開き終えた。飛ばした操作の数と、写した時と同じ画面かを渡す */
  opened(skipped: number, same: boolean): void;
  wear?: typeof wear;
  scrolled?: typeof scrolled;
}
export interface Device extends HTMLIFrameElement {
  specflowTask?: Task;
}

/** 大きさを決めた iframe の中なら、その役をして true を返す */
export function boarded(): boolean {
  const task = (window.frameElement as Device | null)?.specflowTask;
  if (!task) return false;
  const { restore } = task;
  task.restore = undefined;
  Object.assign(task, { wear, scrolled });
  window.addEventListener("keydown", (e) => task.keyed(e), true);
  const page = new Page(
    restore
      ? { storages: restore.storages, frame: Promise.resolve(restore) }
      : null,
  );
  void page
    .replay()
    .then((skipped) =>
      task.opened(
        skipped,
        !restore || restore.size.w !== innerWidth || alike(restore),
      ),
    );
  return true;
}
