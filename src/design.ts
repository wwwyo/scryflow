import { PATH } from "./path.ts";
import { realFetch } from "./page.ts";
import type { CommentChange, Design, Feature } from "./types.ts";

const NONE: Design = { features: [], comments: [] };

/** フローとコメントを server とそろえる。agent がファイルを直した時も、少し待てば出る */
export class Files {
  now = NONE;
  readonly #changed: () => void;
  /** 始めの1回を読み終えた */
  readonly ready: Promise<unknown>;
  constructor(changed: () => void) {
    this.#changed = changed;
    this.ready = this.#ask();
    setInterval(() => { if (!document.hidden) void this.#ask(); }, 4000);
  }
  async #ask(to = "design", body?: unknown) {
    const answer = await realFetch(`${PATH}/${to}`, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}).catch(() => null);
    if (!answer?.ok) return false;
    const next: Design = await answer.json();
    if (JSON.stringify(next) === JSON.stringify(this.now)) return true;
    this.now = next;
    this.#changed();
    return true;
  }
  comment(change: CommentChange) { return this.#ask("comment", change); }
  save(feature: Feature) { return this.#ask("feature", feature); }
}

/** agent に貼って渡す形 */
export const letter = ({ comments }: Design) => ["# コメント", "", ...comments.filter(({ done }) => !done).flatMap(({ text, places, steps, replies }) => [
  `- ${text.replace(/\n/g, "\n  ")}`,
  ...places.map(({ page, at, label, html }) => `  - 要素: ${page} \`${at.join(" >>> ")}\`（${label}） \`${html.replace(/\s+/g, " ").replace(/`/g, "'")}\``),
  ...steps.length ? [`  - そこまでの操作: ${steps.join(" → ")}`] : [],
  ...(replies ?? []).map(({ by, text: said }) => `  - ${by === "agent" ? "agent" : "本人"}: ${said}`),
])].join("\n");
