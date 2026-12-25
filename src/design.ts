import { collected, describe, file, test } from "./flows.ts";
import { PATH } from "./path.ts";
import { realFetch } from "./page.ts";
import { expect } from "./run.ts";
import type { Comment, CommentChange, Design, Feature, Plan } from "./types.ts";

declare global { interface Window { debugTests?: { file: typeof file; describe: typeof describe; test: typeof test; expect: typeof expect } } }

/** テストのファイルを読み込んで、機能とフローにする */
async function loaded(version: string): Promise<Feature[]> {
  window.debugTests = { file, describe, test, expect };
  const script = Object.assign(document.createElement("script"), { src: `${PATH}/tests.js?${version}` });
  let why: string | undefined;
  const upset = (e: ErrorEvent) => {
    if (e.filename !== script.src) return;
    why = e.message.replace(/^Uncaught Error: /, "");
    e.stopImmediatePropagation();
    e.preventDefault();
  };
  window.addEventListener("error", upset, true);
  await new Promise((done) => { script.onload = script.onerror = done; document.documentElement.append(script); });
  window.removeEventListener("error", upset, true);
  script.remove();
  delete window.debugTests;
  const features = collected();
  if (why !== undefined) throw new Error(why);
  return features;
}

/** フローとコメントを server とそろえる。agent がファイルを直した時も、少し待てば出る */
export class Files {
  features: Feature[] = [];
  comments: Comment[] = [];
  /** テストのファイルが読めない理由。その間は、前に読めた物を出す */
  wrong = "";
  #tests = "";
  readonly #changed: () => void;
  /** 始めの1回を読み終えた */
  readonly ready: Promise<unknown>;
  constructor(changed: () => void) {
    this.#changed = changed;
    this.ready = this.#ask();
    setInterval(() => { if (!document.hidden) void this.#ask(); }, 2000);
  }
  /** できなければ、その理由を返す */
  async #ask(to = "design", body?: unknown): Promise<string | null> {
    const answer = await realFetch(`${PATH}/${to}`, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}).catch(() => null);
    if (!answer?.ok) return await answer?.text() || "保存できませんでした。dev server が動いているか確かめてください";
    const { tests, comments }: Design = await answer.json();
    const fresh = tests !== this.#tests;
    if (fresh) {
      this.#tests = tests;
      try { this.features = await loaded(tests); this.wrong = ""; } catch (e) { this.wrong = e instanceof Error ? e.message : String(e); }
    }
    if (!fresh && JSON.stringify(comments) === JSON.stringify(this.comments)) return null;
    this.comments = comments;
    this.#changed();
    return null;
  }
  comment(change: CommentChange) { return this.#ask("comment", change); }
  plan(plan: Plan) { return this.#ask("plan", plan); }
}

/** agent に貼って渡す形 */
export const letter = (comments: Comment[]) => ["# コメント", "", ...comments.filter(({ done }) => !done).flatMap(({ text, places, screen, file: from, replies }) => [
  `- ${text.replace(/\n/g, "\n  ")}`,
  ...screen ? [`  - 画面: ${screen.join(" › ")}${from ? `（${from}）` : ""}`] : [],
  ...places.map(({ page, at, label, html }) => `  - 要素: ${page} \`${at.join(" >>> ")}\`（${label}） \`${html.replace(/\s+/g, " ").replace(/`/g, "'")}\``),
  ...(replies ?? []).map(({ by, text: said }) => `  - ${by === "agent" ? "agent" : "本人"}: ${said}`),
])].join("\n");
