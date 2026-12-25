// 右の欄。付けたコメントの一覧。
import { letter } from "./design.ts";
import { el } from "./dom.ts";
import { button } from "./ui.ts";
import type { Comment } from "./types.ts";

/** 図の上の番号と同じ順に並べる */
export function drawNotes(root: HTMLElement, comments: Comment[], read: (comment: Comment) => void) {
  const copy = button("まとめてコピー", async () => { await navigator.clipboard.writeText(letter(comments)); copy.textContent = "コピーしました"; }, "small");
  root.replaceChildren(
    el("ol", {}, ...comments.map((note, i) => {
      const last = note.replies?.at(-1);
      const row = el("button", { type: "button", className: "comment", onclick: () => read(note) },
        el("i", {}, String(i + 1)), el("span", {}, note.text,
          el("small", {}, note.screen?.slice(-1)[0] ?? note.places[0]?.page ?? ""),
          ...last ? [el("small", { className: "said" }, `${last.by === "agent" ? "agent" : "返信"}: ${last.text}`)] : []));
      row.classList.toggle("done", Boolean(note.done));
      return el("li", {}, row);
    })),
    ...comments.some(({ done }) => !done) ? [copy] : comments.length ? [] : [el("p", { className: "quiet" }, "まだコメントがありません")]);
}
