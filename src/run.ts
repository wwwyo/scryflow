// フローを、見えない iframe の中で始めから流す。1つ操作するごとに画面を写し、確かめることを確かめる。
import { el, sleep } from "./dom.ts";
import type { Way } from "./flows.ts";
import type { Inside, Job, Seat, Shot } from "./inside.ts";
import type { Frame, Step, Verdict } from "./types.ts";

/** ページが移るのを待つ長さ */
const PATIENCE = 12_000;

/** ページが開くか、今のページで済むまで待つ。どちらも無ければ null */
async function settled(job: Job, old?: Inside, done = () => false): Promise<Inside | null> {
  for (const end = performance.now() + PATIENCE; performance.now() < end; await sleep(10)) {
    if (job.page && job.page !== old) { if (job.page.ready) return job.page; } else if (old && done() && !old.leaving) return old;
  }
  return null;
}
async function seated<T>(root: ParentNode & Node, open: string, given: Partial<Job>, use: (job: Job) => Promise<T>): Promise<T> {
  const seat: Seat = el("iframe", { className: "seat", tabIndex: -1, ariaHidden: "true" });
  const job: Job = { local: new Map(), session: new Map(), swaps: [], writes: false, ...given };
  seat.debugJob = job;
  seat.style.width = `${innerWidth}px`;
  seat.style.height = `${innerHeight}px`;
  seat.src = open;
  root.append(seat);
  try { return await use(job); } finally { seat.remove(); }
}

export function run(root: ParentNode & Node, { open, swaps, scenes }: Way, writes: boolean, took: (id: string, shot: Shot) => Promise<void>): Promise<Pick<Verdict, "wrong" | "stopped">> {
  return seated(root, open, { swaps, writes }, async (job) => {
    const wrong: Verdict["wrong"] = {};
    const stop = (at: number, why: string, todo = false) => ({ wrong, stopped: { at, why, todo } });
    let page = await settled(job);
    if (!page) return stop(0, `${open} が開きません`);
    for (const { id, k, own, step, sees } of scenes) {
      if (step?.kind === "todo") return stop(own ? k : 0, "まだ画面にありません", true);
      if (step) {
        const { next, why } = await go(job, page, step);
        if (why || !next) return stop(own ? k : 0, why ?? "移った先のページが開きません");
        page = next;
      }
      if (!own) continue;
      const bad = await page.check(sees);
      if (bad) wrong[k] = bad;
      await took(id, page.shot());
    }
    return { wrong };
  });
}
async function go(job: Job, page: Inside, step: Step) {
  let said: string | null | undefined;
  void page.act(step).then((x) => { said = x; });
  const next = await settled(job, page, () => said !== undefined);
  return { next, why: next === page ? said ?? null : null };
}
/** 記録した状態を、その返事のままやり直して写す */
export const redo = (root: ParentNode & Node, frame: Frame) => seated(root, frame.opened, { frame }, async (job) => (await settled(job))?.shot() ?? null);
