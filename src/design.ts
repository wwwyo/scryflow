import { PATH } from "./path.ts";
import { realFetch } from "./page.ts";
import type { CommentChange, Design, Spot } from "./types.ts";

const NONE: Design = { features: [], comments: [] };

/** 要件とコメントを server とそろえる。agent がファイルを直した時も、少し待てば出る */
export class Files {
  now = NONE;
  readonly #changed: () => void;
  constructor(changed: () => void) {
    this.#changed = changed;
    void this.#ask();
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
  link(feature: string, item: string, spots: Spot[]) { return this.#ask("link", { feature, item, spots }); }
}

/** agent に貼って渡す形 */
export const letter = ({ comments }: Design) => ["# コメント", "", ...comments.filter(({ done }) => !done).flatMap(({ text, spot, html, steps, replies }) => [
  `- ${text.replace(/\n/g, "\n  ")}`,
  `  - 要素: ${spot.page} \`${spot.at.join(" >>> ")}\`（${spot.label}）`,
  ...steps.length ? [`  - そこまでの操作: ${steps.join(" → ")}`] : [],
  `  - HTML: \`${html.replace(/\s+/g, " ").replace(/`/g, "'")}\``,
  ...(replies ?? []).map(({ by, text: said }) => `  - ${by === "agent" ? "agent" : "本人"}: ${said}`),
])].join("\n");
