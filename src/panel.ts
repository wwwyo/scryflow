// 左の欄。機能ごとの要件と、それを満たす画面、コメントの一覧。どれも閉じて始まる。
import { letter, type Files } from "./design.ts";
import { el } from "./dom.ts";
import { button, icon, tool, type IconName } from "./ui.ts";
import type { Pointing, Stage } from "./pointing.ts";
import type { Comment, Feature, Spot } from "./types.ts";

interface Hooks {
  files: Files;
  pointing: Pointing;
  stage: () => Stage;
  /** 見えるように動かす */
  bring: (spot: Spot, state?: string | null) => void;
  close: () => void;
}

export class Panel {
  readonly root = el("aside", { className: "panel float", ariaLabel: "要件とコメント" });
  readonly #hooks: Hooks;
  /** 開いている機能と、選んでいる要件 */
  readonly #open = new Set<string>();
  #chosen = "";

  constructor(hooks: Hooks) {
    this.#hooks = hooks;
    this.draw();
  }
  draw() {
    const { files, close } = this.#hooks;
    const { features, comments } = files.now;
    const top = this.root.scrollTop;
    this.root.replaceChildren(
      el("header", {}, el("h1", {}, "要件"), tool("panel", "欄を畳む", close, { expanded: true })),
      ...features.length ? features.map((feature) => this.#feature(feature)) : [el("p", { className: "quiet" }, "design/screens/<機能>/requirements.md を置くと、ここに出ます")],
      this.#comments(comments));
    this.root.scrollTop = top;
    this.#light();
  }
  /** 選んでいる要件の要素を囲む */
  #light(spots?: Spot[]) {
    const [feature = "", item = ""] = this.#chosen.split("/");
    this.#hooks.pointing.lit = spots ?? this.#hooks.files.now.features.find(({ id }) => id === feature)?.links[item] ?? [];
  }
  #fold(id: string, mark: IconName, name: string, tail: string, ...inside: (Node | string)[]): HTMLElement {
    const root = el("details", { open: this.#open.has(id) }, el("summary", {}, el("span", { className: "mark" }, icon(mark), icon("next")), el("b", {}, name), el("small", {}, tail)), el("div", { className: "inside" }, ...inside));
    root.addEventListener("toggle", () => { if (root.open) this.#open.add(id); else this.#open.delete(id); });
    return root;
  }
  #feature(feature: Feature): HTMLElement {
    const { id, docs, links } = feature;
    const bodies = docs.map(({ blocks }) => {
      const body = el("div", { className: "doc" });
      // markdown.ts が HTML を文字として扱った後の物
      body.innerHTML = blocks.join("");
      return body;
    });
    const items = bodies.flatMap((body) => [...body.querySelectorAll<HTMLElement>("li[data-item]")]);
    for (const li of items) this.#item(feature, li);
    const met = items.filter(({ dataset }) => links[dataset.item ?? ""]?.length).length;
    return this.#fold(id, "feature", id, items.length ? `${met} / ${items.length}` : "", ...bodies.length > 1 ? bodies.map((body, i) => this.#fold(`${id}:${i}`, "link", docs[i]?.title ?? "", "", body)) : bodies);
  }
  #item({ id, links }: Feature, li: HTMLElement) {
    const { files, pointing, stage, bring } = this.#hooks;
    const item = li.dataset.item ?? "";
    const key = `${id}/${item}`;
    const spots = links[item] ?? [];
    const seen = spots.reduce((sum, spot) => sum + stage().count(spot), 0);
    const chosen = this.#chosen === key;
    const row = el("button", { type: "button", className: "item", onclick: () => {
      this.#chosen = chosen ? "" : key;
      this.draw();
      if (!chosen && spots[0]) bring(spots[0]);
    } }, el("span", {}, li.textContent ?? ""), el("small", {}, spots.length ? seen ? `${seen} か所` : "ここには無い" : "画面なし"));
    row.ariaPressed = String(chosen);
    row.classList.toggle("bare", !spots.length);
    row.addEventListener("pointerenter", () => this.#light(spots));
    row.addEventListener("pointerleave", () => this.#light());
    li.replaceChildren(row, ...chosen ? [el("div", { className: "spots" },
      ...spots.map((spot) => el("div", {}, button(spot.label, () => bring(spot)), button("外す", () => void files.link(id, item, spots.filter((x) => x !== spot))))),
      button("画面の要素とつなぐ", () => pointing.turn({ kind: "link", took: (spot) => void files.link(id, item, [...spots, spot]) }), "small"))] : []);
  }
  #comments(comments: Comment[]) {
    const left = comments.filter(({ done }) => !done).length;
    const copy = button("まとめてコピー", async () => { await navigator.clipboard.writeText(letter(this.#hooks.files.now)); copy.textContent = "コピーしました"; }, "small");
    return this.#fold("comments", "comment", "コメント", left ? String(left) : "", el("ol", { className: "comments" }, ...comments.map((note) => {
      const row = el("button", { type: "button", className: "item", onclick: () => { this.#hooks.bring(note.spot, note.state); this.#hooks.pointing.read(note); } }, el("span", {}, note.text), el("small", {}, note.done ? "対応済み" : note.replies?.at(-1)?.by === "agent" ? "返信あり" : ""));
      row.classList.toggle("bare", Boolean(note.done));
      return el("li", {}, row);
    })), ...left ? [copy] : comments.length ? [] : [el("p", { className: "quiet" }, "まだありません")]);
  }
}
