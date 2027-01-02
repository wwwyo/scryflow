import { gridOf, differ } from "./grid.ts";
import { Page } from "./page.ts";
import { scrolled } from "./snapshot.ts";
import { wear } from "./theme.ts";
import type { Frame } from "./types.ts";

const SAME = 0.003;
export const alike = ({ grid, size }: Frame) =>
  differ(grid, gridOf(), size) < SAME;

export interface Task {
  restore?: Frame | undefined;
  keyed(e: KeyboardEvent): void;
  opened(skipped: number, same: boolean): void;
  wear?: typeof wear;
  scrolled?: typeof scrolled;
}
export interface Device extends HTMLIFrameElement {
  scryflowTask?: Task;
}

export function boarded(): boolean {
  const task = (window.frameElement as Device | null)?.scryflowTask;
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
