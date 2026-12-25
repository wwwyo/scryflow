// フローを流す iframe の中の側。保存領域を仮の物に替え、外から頼まれた操作をして、画面を写す。
import { el, find, reveal, sleep, textOf, words } from "./dom.ts";
import { gridOf } from "./grid.ts";
import { Page } from "./page.ts";
import { shoot } from "./snapshot.ts";
import type { Check, Frame, Step, Swap } from "./types.ts";

export type Shot = Omit<Frame, "id" | "link">;
/** iframe に付けて、中に渡す物。ページを移っても残る */
export interface Job {
  local: Map<string, string>;
  session: Map<string, string>;
  swaps: Swap[];
  /** 書き込みの通信も送るか */
  writes: boolean;
  /** 記録した状態をやり直す時の、その状態 */
  frame?: Frame;
  /** 今開いているページ */
  page?: Inside;
}
export interface Inside {
  ready: boolean;
  /** 別のページへ移り始めた */
  leaving: boolean;
  /** できなければ、その理由 */
  act(step: Step): Promise<string | null>;
  /** 確かめて、だめなら理由を返す */
  check(checks: Check[]): Promise<string | null>;
  shot(): Shot;
}
export interface Seat extends HTMLIFrameElement { debugJob?: Job }

const storage = (kept: Map<string, string>): Storage => {
  const own = {
    getItem: (key: string) => kept.get(String(key)) ?? null,
    setItem: (key: string, value: string) => { kept.set(String(key), String(value)); },
    removeItem: (key: string) => { kept.delete(String(key)); },
    clear: () => kept.clear(),
    key: (i: number) => [...kept.keys()][i] ?? null,
  };
  return new Proxy(Object.create(Storage.prototype) as Storage, {
    get: (_, key) => key === "length" ? kept.size : typeof key === "symbol" ? undefined : key in own ? own[key as keyof typeof own] : kept.get(key),
    set: (_, key, value) => { kept.set(String(key), String(value)); return true; },
    has: (_, key) => key in own || kept.has(String(key)),
    deleteProperty: (_, key) => { kept.delete(String(key)); return true; },
    ownKeys: () => [...kept.keys()],
    getOwnPropertyDescriptor: (_, key) => kept.has(String(key)) ? { value: kept.get(String(key)), writable: true, enumerable: true, configurable: true } : undefined,
  });
};

/** フローを流す iframe の中なら、その役をして true を返す */
export function hired(): boolean {
  const job = (window.frameElement as Seat | null)?.debugJob;
  if (!job) return false;
  for (const [name, kept] of [["localStorage", job.local], ["sessionStorage", job.session]] as const) Object.defineProperty(window, name, { configurable: true, value: storage(kept) });
  // なめらかに動くスクロールの途中を写さない
  document.documentElement.append(el("style", {}, "* { scroll-behavior: auto !important; }"));
  let upset: string | null = null;
  window.addEventListener("error", ({ message }) => { upset ??= `エラーが出ました: ${message}`; });
  window.addEventListener("unhandledrejection", ({ reason }) => { upset ??= `エラーが出ました: ${reason instanceof Error ? reason.message : String(reason)}`; });
  const { frame } = job;
  const page = new Page(null, frame ? { storages: frame.storages, frame: Promise.resolve(frame) } : null, job);
  const inside: Inside = {
    ready: false,
    leaving: false,
    act: async (step) => await page.act(step) ? null : `「${step.label}」が見つかりません`,
    check: async (checks) => {
      const missing = ({ at, text }: Check) => { const node = find(at); return !node?.checkVisibility() || text !== undefined && !textOf(node).includes(words(text)); };
      let bad: Check | undefined;
      for (let i = 0; i < 20 && (bad = checks.find(missing)); i++) await sleep(25);
      if (!bad) reveal(checks[0] && find(checks[0].at));
      return bad ? bad.text === undefined ? `「${bad.label}」が見えません` : `「${bad.text}」と出ていません` : page.held ? "書き込みがあるので、流すボタンを押した時だけ流します" : upset;
    },
    shot: () => ({ ...page.take(), ...shoot(), grid: gridOf(), made: Date.now() }),
  };
  addEventListener("beforeunload", () => { inside.leaving = true; });
  job.page = inside;
  void page.replay().then(() => { inside.ready = true; });
  return true;
}
