// フローを流す iframe の中の側。保存領域を仮の物に替え、外から頼まれた操作をして、画面を写す。
import { el, labelOf, pathOf, reveal } from "./dom.ts";
import { gridOf } from "./grid.ts";
import { all, type Query } from "./locate.ts";
import { Page, type Rules } from "./page.ts";
import { shoot } from "./snapshot.ts";
import { pretend } from "./store.ts";
import type { Frame, Step } from "./types.ts";

export type Shot = Omit<Frame, "id" | "pressed" | "needs">;
/** iframe に付けて、中に渡す物。ページを移っても残る */
export interface Job extends Rules {
  local: Map<string, string>;
  session: Map<string, string>;
  /** 今開いているページ */
  page?: Inside;
}
export interface Inside {
  ready: boolean;
  /** 別のページへ移り始めた */
  leaving: boolean;
  all(query: Query): Element[];
  aim(node: Element): Pick<Step, "at" | "label">;
  /** 押す所が無ければ false */
  act(step: Step): Promise<boolean>;
  /** 書き込みを止めた */
  held(): boolean;
  /** 画面で起きたエラー */
  upset(): string | null;
  /** node が見える所まで動かして写す */
  shot(node?: Element): Shot;
}
export interface Seat extends HTMLIFrameElement {
  scryflowJob?: Job;
}

/** フローを流す iframe の中なら、その役をして true を返す */
export function hired(): boolean {
  const job = (window.frameElement as Seat | null)?.scryflowJob;
  if (!job) return false;
  pretend(job.local, job.session);
  // なめらかに動くスクロールの途中を写さない
  document.documentElement.append(
    el("style", {}, "* { scroll-behavior: auto !important; }"),
  );
  let upset: string | null = null;
  window.addEventListener("error", ({ message }) => {
    upset ??= `Page error: ${message}`;
  });
  window.addEventListener("unhandledrejection", ({ reason }) => {
    upset ??= `Page error: ${reason instanceof Error ? reason.message : String(reason)}`;
  });
  const page = new Page(null, job);
  const inside: Inside = {
    ready: false,
    leaving: false,
    all: (query) => all(query, document),
    aim: (node) => ({ at: pathOf(node), label: labelOf(node) }),
    act: (step) => page.act(step),
    held: () => page.held,
    upset: () => upset,
    shot: (node) => {
      reveal(node);
      return { ...page.take(), ...shoot(), grid: gridOf(), made: Date.now() };
    },
  };
  addEventListener("beforeunload", () => {
    inside.leaving = true;
  });
  job.page = inside;
  void page.replay().then(() => {
    inside.ready = true;
  });
  return true;
}
