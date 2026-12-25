// 操作を1つするごとに、その後の画面を状態として記録する。
import { controlOf, find } from "./dom.ts";
import { differ, gridOf, type Grid } from "./grid.ts";
import type { Page } from "./page.ts";
import { shoot } from "./snapshot.ts";
import { marks, put, states } from "./store.ts";
import { isFlow, onward } from "./flows.ts";
import type { Feature, State, Step } from "./types.ts";

/** これより小さい違い（時刻の字など）は、同じ画面とみなす */
const SAME = 0.003;
/** 続けて打つ字は、手が止まるまで1つの操作にまとめる */
const TYPING = 500;

export class Recorder {
  readonly #page: Page;
  readonly #features: () => Promise<Feature[]>;
  #before?: Grid;
  /** 記録を待っている操作。替わったら、前の待ちはやめる */
  #waiting?: Step;
  #saving: Promise<void> = Promise.resolve();

  constructor(page: Page, features: () => Promise<Feature[]>) {
    this.#page = page;
    this.#features = features;
    page.aim = (going) => this.#aim(going);
    page.did = (step) => this.#did(step);
    // 別のページへ移る操作は、移った先の画面で記録する
    addEventListener("beforeunload", () => { this.#waiting = undefined; });
    window.addEventListener("pageshow", ({ persisted }) => { if (persisted) void this.arrive(); });
  }

  /** 操作の直前。前の操作の結果を待っていれば、ここまでの画面で記録する。going は、打っている途中の字や押し続けているキー */
  #aim(going: boolean) {
    if (going && this.#waiting) return;
    this.#finish();
    this.#before = gridOf();
  }
  #did(step: Step) {
    const now = marks.get("now");
    const last = this.#waiting;
    const more = last && last.kind === step.kind && last.label === step.label && last.at.join() === step.at.join();
    if (now) marks.set("now", { ...now, since: [...now.since.slice(0, more ? -1 : undefined), step] });
    this.#waiting = step;
    void (async () => {
      if (step.kind === "input") await new Promise((done) => setTimeout(done, TYPING));
      if (this.#waiting !== step) return;
      await this.#page.quiet();
      if (this.#waiting === step) this.#finish();
    })();
  }
  #finish() {
    const step = this.#waiting;
    if (!step) return;
    this.#waiting = undefined;
    const grid = gridOf();
    const target = find(step.at);
    const now = marks.get("now");
    // 押しても何も起きない余白は、操作とみなさない
    if (now && step.kind === "click" && target && !controlOf(target) && this.#before && differ(this.#before, grid, { w: innerWidth, h: innerHeight }) < SAME) marks.set("now", { ...now, since: now.since.slice(0, -1) });
    else this.#keep(grid);
  }
  #keep(grid: Grid) {
    const taken = { ...this.#page.take(), ...shoot(), grid, made: Date.now() };
    const id = crypto.randomUUID();
    const now = marks.get("now");
    const steps = now?.since ?? [];
    if (now) marks.set("now", { ...now, since: [] });
    this.#saving = this.#saving.then(async () => {
      const from = marks.get("now")?.id;
      const same = await this.#known(from, steps, taken);
      if (!same) await put({ ...taken, id, link: from && steps.length ? { from, kind: "step", steps } : null });
      // 待っている間にした操作は、次の状態のために残す
      marks.set("now", { id: same ?? id, since: marks.get("now")?.since ?? [] });
    });
  }
  /** もうある枠と同じ所に来たなら、その枠。フローのとおりに触っている間は、記録を増やさない */
  async #known(from: string | undefined, steps: Step[], { page, grid, size, opened }: Pick<State, "page" | "grid" | "size"> & { opened: string }) {
    const [features, all] = [await this.#features(), await states()];
    const making = marks.get("making");
    if (steps.length) {
      let at = from;
      for (const step of steps) at = at && !making ? onward(features, all, at, step) : undefined;
      return at;
    }
    const { pathname, search, hash } = new URL(opened);
    const starts = features.flatMap(({ id, flows }) => flows.flatMap(({ name, start, swap }) => "open" in start && !swap && start.open === pathname + search + hash ? [{ id, name }] : []));
    const start = starts.find(({ id, name }) => id === making?.feature && name === making.flow) ?? starts[0];
    return start ? `${start.id}/${start.name}#0` : all.findLast((x) => !isFlow(x.id) && x.page === page && x.link?.kind !== "reply" && differ(x.grid, grid, size) < SAME)?.id;
  }
  /** ページを開いた所を記録する */
  arrive() {
    const now = marks.get("now");
    const [way] = performance.getEntriesByType("navigation");
    const { from, entry } = navigation.activation ?? {};
    const by = from && entry && from.index >= 0 ? entry.index - from.index : 0;
    if (now && !now.since.length && by && way instanceof PerformanceNavigationTiming && way.type !== "reload" && navigation.activation?.navigationType === "traverse") marks.set("now", { ...now, since: [{ kind: "history", by, label: by < 0 ? "戻る" : "進む", at: [] }] });
    this.#keep(gridOf());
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
