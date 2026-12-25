// 要素を指す。コメントを書く・要件とつなぐ・つないだ所を囲む。本物の画面と俯瞰のどちらでも、同じ口（Stage）で動く。
import { el } from "./dom.ts";
import type { Comment, CommentChange, Spot } from "./types.ts";

export interface Hit { spot: Spot; state: string | null; html: string; box: DOMRect }
export interface Stage {
  pick(x: number, y: number): Hit | null;
  /** その要素が見えている所。state があれば、その状態の枠だけ */
  boxes(spot: Spot, state?: string | null): DOMRect[];
  /** その要素のある画面の数。スクロールしないと見えない所も数える */
  count(spot: Spot): number;
  /** コメントを付けた所までの操作 */
  steps(state: string | null): string[];
}
interface Hooks {
  stage: () => Stage;
  comments: () => Comment[];
  send: (change: CommentChange) => Promise<boolean>;
  /** 指すのを始めた・やめた */
  turned: () => void;
  wheel: (e: WheelEvent) => void;
}
type Mode = { kind: "comment" } | { kind: "link"; took: (spot: Spot) => void };
const button = (label: string, onclick: () => void, className = "") => el("button", { type: "button", className, onclick }, label);

export class Pointing {
  readonly root = el("div", { className: "pointing" });
  mode: Mode | null = null;
  /** 囲んで見せる要素 */
  lit: Spot[] = [];
  readonly #hooks: Hooks;
  readonly #rings = el("div");
  readonly #pins = el("div");
  readonly #layer = el("div", { className: "aim", hidden: true });
  readonly #aimed = el("div", { className: "box", hidden: true });
  #card?: { root: HTMLElement; at: () => DOMRect | undefined };

  constructor(hooks: Hooks) {
    this.#hooks = hooks;
    this.root.append(this.#rings, this.#layer, this.#aimed, this.#pins);
    this.#layer.addEventListener("pointermove", (e) => {
      const box = hooks.stage().pick(e.clientX, e.clientY)?.box;
      this.#aimed.hidden = !box;
      if (box) place(this.#aimed, box);
    });
    this.#layer.addEventListener("wheel", (e) => { e.preventDefault(); hooks.wheel(e); }, { passive: false });
    this.#layer.addEventListener("click", (e) => {
      const hit = hooks.stage().pick(e.clientX, e.clientY);
      const { mode } = this;
      if (!hit || !mode) return;
      if (mode.kind === "link") { this.turn(null); mode.took(hit.spot); } else this.#write(hit, new DOMRect(e.clientX, e.clientY));
    });
    const tick = () => { this.#draw(); requestAnimationFrame(tick); };
    tick();
  }

  turn(mode: Mode | null) {
    this.mode = mode;
    this.#layer.hidden = !mode;
    this.#aimed.hidden = true;
    this.close();
    this.#hooks.turned();
  }
  /** 開いている物を1つ閉じる。何も無ければ false */
  back() {
    if (this.#card) { this.close(); return true; }
    if (this.mode) { this.turn(null); return true; }
    return false;
  }
  close() {
    this.#card?.root.remove();
    this.#card = undefined;
  }

  #draw() {
    const stage = this.#hooks.stage();
    fill(this.#rings, this.lit.flatMap((spot) => stage.boxes(spot)), () => el("div", { className: "box" }), place);
    const pins = this.#hooks.comments().flatMap((note, i) => { const [box] = stage.boxes(note.spot, note.state); return box ? [{ note, box, no: i + 1 }] : []; });
    fill(this.#pins, pins, () => el("button", { type: "button", className: "pin" }), (pin, { note, box, no }) => {
      pin.style.translate = `${Math.min(innerWidth - 24, box.right - 10)}px ${Math.max(2, box.top - 10)}px`;
      if (pin.textContent !== String(no)) pin.textContent = String(no);
      pin.classList.toggle("done", Boolean(note.done));
      pin.ariaLabel = `コメント ${no}: ${note.text}`;
      pin.onclick = () => this.read(note);
    });
    const at = this.#card?.at();
    if (this.#card && at) {
      const { offsetWidth: w, offsetHeight: h } = this.#card.root;
      this.#card.root.style.translate = `${Math.max(8, Math.min(innerWidth - w - 8, at.right + 14))}px ${Math.max(8, Math.min(innerHeight - h - 8, at.top))}px`;
    }
  }
  #open(at: () => DOMRect | undefined, name: string, save: () => void, ...children: (Node | string)[]) {
    this.close();
    const root = el("form", { className: "note-card float", ariaLabel: name }, ...children);
    root.addEventListener("submit", (e) => { e.preventDefault(); save(); });
    root.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.isComposing) { e.preventDefault(); save(); } });
    this.root.append(root);
    this.#card = { root, at };
    root.querySelector("textarea")?.focus({ preventScroll: true });
  }
  #write({ spot, state, html }: Hit, at: DOMRect) {
    const area = el("textarea", { placeholder: "コメント", ariaLabel: "コメント" });
    const why = el("p", { className: "why" });
    this.#open(() => at, "コメントを書く", async () => {
      const text = area.value.trim();
      if (!text) return;
      const sent = await this.#hooks.send({ id: crypto.randomUUID(), made: new Date().toISOString(), text, state, spot, html, steps: this.#hooks.stage().steps(state) });
      if (sent) this.turn(null); else why.textContent = "保存できませんでした。dev server が動いているか確かめてください";
    }, el("small", {}, spot.label), area, why, el("div", { className: "ends" }, button("やめる", () => this.close()), el("button", { className: "strong" }, "残す")));
  }
  read(note: Comment) {
    const area = el("textarea", { placeholder: "返信", ariaLabel: "返信", rows: 1 });
    const send = async (change: CommentChange) => { if (await this.#hooks.send(change)) this.close(); };
    this.#open(() => this.#hooks.stage().boxes(note.spot, note.state)[0] ?? new DOMRect(innerWidth / 2, innerHeight / 3), "コメント", () => {
      const reply = area.value.trim();
      if (reply) void send({ id: note.id, reply });
    },
      el("small", {}, note.spot.label), el("p", {}, note.text),
      ...(note.replies ?? []).map(({ by, text }) => el("p", { className: by }, el("small", {}, by === "agent" ? "agent" : "返信"), text)),
      area, el("div", { className: "ends" }, button("消す", () => void send({ id: note.id, gone: true })), button(note.done ? "まだ終わっていない" : "対応済み", () => void send({ id: note.id, done: !note.done })), el("button", { className: "strong" }, "返信")));
  }
}

const place = (node: HTMLElement, { x, y, width, height }: DOMRect) => {
  node.style.translate = `${x - 3}px ${y - 3}px`;
  node.style.width = `${width + 6}px`;
  node.style.height = `${height + 6}px`;
};
/** 要る数だけ要素をそろえて、1つずつ直す */
function fill<T>(root: HTMLElement, items: T[], make: () => HTMLElement, set: (node: HTMLElement, item: T) => void) {
  while (root.childElementCount > items.length) root.lastElementChild?.remove();
  while (root.childElementCount < items.length) root.append(make());
  items.forEach((item, i) => { const node = root.children[i]; if (node instanceof HTMLElement) set(node, item); });
}
