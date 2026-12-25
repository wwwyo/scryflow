// 操作の前と後の画面を比べ、変わっていれば状態として記録する。
import { controlOf, find } from "./dom.ts";
import { differ, gridOf, visible, without, type Clip, type Grid } from "./grid.ts";
import type { Page } from "./page.ts";
import { shoot } from "./snapshot.ts";
import { marks, put, states } from "./store.ts";
import type { State, Step } from "./types.ts";

/** これより小さい違い（時刻の字など）は、変わっていないとみなす */
const SAME = 0.003;
/** 続けて打つ字は、手が止まるまで1つの操作にまとめる */
const TYPING = 500;

const boxesOf = (target: Element | null): Clip[] => {
  const box = target && controlOf(target)?.getBoundingClientRect();
  return box ? [new DOMRect(box.x + scrollX, box.y + scrollY, box.width, box.height)] : [];
};

export class Recorder {
  readonly #page: Page;
  readonly #told: () => void;
  #before?: { grid: Grid; page: string; boxes: Clip[] };
  #typing = false;
  /** 記録を待っている操作。替わったら、前の待ちはやめる */
  #waiting?: Step;
  #saving: Promise<void> = Promise.resolve();

  constructor(page: Page, told: () => void) {
    this.#page = page;
    this.#told = told;
    page.aim = (target, typing) => this.#aim(target, typing);
    page.did = (step) => this.#did(step);
  }

  /** 操作の直前。前の操作の結果を待っていれば、ここまでの画面で記録する */
  #aim(target: Element | null, typing: boolean) {
    if (this.#waiting && typing && this.#typing) return;
    this.#finish();
    this.#before = { grid: gridOf(), page: location.pathname, boxes: boxesOf(target) };
  }
  #did(step: Step) {
    const now = marks.get("now");
    // 打っている途中の字は、最後の1つだけを残す
    if (now) marks.set("now", { ...now, since: [...now.since.slice(0, step.kind === "input" && this.#typing && this.#waiting ? -1 : undefined), { label: step.label, at: step.at }] });
    this.#before ??= { grid: gridOf(), page: location.pathname, boxes: [] };
    this.#typing = step.kind === "input";
    this.#waiting = step;
    void (async () => {
      if (this.#typing) await new Promise((done) => setTimeout(done, TYPING));
      if (this.#waiting !== step) return;
      await this.#page.quiet();
      if (this.#waiting === step) this.#finish();
    })();
  }
  #finish() {
    const before = this.#before;
    const target = this.#waiting;
    if (!target || !before) return;
    this.#waiting = undefined;
    this.#before = undefined;
    this.#typing = false;
    const grid = gridOf();
    // 打った字や押したボタンの色のような、操作した物そのものの変化は数えない
    const own = [before.boxes, boxesOf(find(target.at))].flat();
    const change = before.page === location.pathname ? differ(without(before.grid, own), without(grid, own), { w: innerWidth, h: innerHeight }, visible()) : 1;
    if (change >= SAME) this.#keep(grid, change);
    else this.#idle();
  }
  /** 余白を押しただけの操作は、線に添えない */
  #idle() {
    const now = marks.get("now");
    const last = now?.since.at(-1);
    const target = last && find(last.at);
    if (now && target && !controlOf(target)) marks.set("now", { ...now, since: now.since.slice(0, -1) });
  }
  /** 同じ画面を前に記録していれば、そこに戻ったとみなす */
  #keep(grid: Grid, change: number) {
    const taken = { ...this.#page.take(), ...shoot(), grid, change, made: Date.now() };
    const id = crypto.randomUUID();
    const now = marks.get("now");
    const steps = now?.since ?? [];
    if (now) marks.set("now", { ...now, since: [] });
    this.#saving = this.#saving.then(async () => {
      const from = marks.get("now")?.id;
      const same = (await states()).findLast((x) => x.page === taken.page && x.link?.kind !== "reply" && differ(x.grid, grid, taken.size) < SAME);
      if (!same) await put({ ...taken, id, link: from && steps.length ? { from, kind: "step", steps } : null });
      // 待っている間にした操作は、次の状態のために残す
      marks.set("now", { id: same?.id ?? id, since: marks.get("now")?.since ?? [] });
      this.#told();
    });
  }
  /** ページを開いた所を記録する */
  arrive() {
    const now = marks.get("now");
    const [way] = performance.getEntriesByType("navigation");
    if (now && !now.since.length && way instanceof PerformanceNavigationTiming && way.type === "back_forward") marks.set("now", { ...now, since: [{ label: "戻る・進む", at: [] }] });
    this.#keep(gridOf(), 1);
    return this.#saving;
  }
  /** 待っている記録を済ませる */
  async flush() {
    this.#finish();
    await this.#saving;
  }
}

/** 残した時と同じ見た目か */
export const alike = ({ grid, size }: State) => differ(grid, gridOf(), size) < SAME;
