// 要素を指す。コメントを書く・確かめる所を選ぶ・選んだ所を囲む。本物の画面と俯瞰のどちらでも、同じ口（Stage）で動く。
import { el, type Look } from "./dom.ts";
import { button } from "./ui.ts";
import type { Comment, CommentChange, Place, Spot } from "./types.ts";

export interface Hit { spot: Spot; state: string | null; html: string; text: string; look: Look; /** 画面での位置と、図の倍率 */ box: DOMRect; scale: number }
export interface Stage {
  pick(x: number, y: number): Hit | null;
  /** 囲んだ中の要素 */
  sweep(area: DOMRect): Hit[];
  /** その要素が見えている所。state があれば、その状態の枠だけ */
  boxes(spot: Spot, state?: string | null): DOMRect[];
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
type Mode = { kind: "comment" } | { kind: "check"; took: (hit: Hit) => void };

/** これより短いドラッグは、押したとみなす */
const SLOP = 5;

export class Pointing {
  readonly root = el("div", { className: "pointing" });
  mode: Mode | null = null;
  /** 塗って見せる要素 */
  lit: { spot: Spot; state: string }[] = [];
  readonly #hooks: Hooks;
  readonly #rings = el("div");
  readonly #pins = el("div");
  readonly #layer = el("div", { className: "aim", hidden: true });
  readonly #aimed = el("div");
  readonly #name = el("div", { className: "name", hidden: true });
  readonly #area = el("div", { className: "area", hidden: true });
  #card?: { root: HTMLElement; at: () => DOMRect | undefined };
  /** コメントを付ける所 */
  #places: Place[] = [];

  constructor(hooks: Hooks) {
    this.#hooks = hooks;
    this.root.append(this.#rings, this.#layer, this.#aimed, this.#name, this.#area, this.#pins);
    let from: DOMPoint | null = null;
    const swept = (e: PointerEvent) => {
      if (!from || this.mode?.kind !== "comment" || Math.hypot(e.clientX - from.x, e.clientY - from.y) < SLOP) return null;
      return new DOMRect(Math.min(from.x, e.clientX), Math.min(from.y, e.clientY), Math.abs(e.clientX - from.x), Math.abs(e.clientY - from.y));
    };
    this.#layer.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      from = new DOMPoint(e.clientX, e.clientY);
      this.#layer.setPointerCapture(e.pointerId);
    });
    this.#layer.addEventListener("pointermove", (e) => {
      const area = swept(e);
      this.#area.hidden = !area;
      if (area) place(this.#area, area);
      const hit = area ? null : hooks.stage().pick(e.clientX, e.clientY);
      this.#show(area ? hooks.stage().sweep(area) : hit ? [hit] : []);
    });
    this.#layer.addEventListener("pointercancel", () => { from = null; this.#area.hidden = true; });
    this.#layer.addEventListener("pointerup", (e) => {
      const area = swept(e);
      const pressed = Boolean(from);
      from = null;
      this.#area.hidden = true;
      const { mode } = this;
      if (!mode || !pressed) return;
      const one = area ? null : hooks.stage().pick(e.clientX, e.clientY);
      const hits = area ? hooks.stage().sweep(area) : one ? [one] : [];
      if (!hits.length) return;
      this.#show([]);
      if (mode.kind === "check") { if (one) mode.took(one); return; }
      const places = hits.map(({ spot, state, html }) => ({ ...spot, state, html }));
      if (e.shiftKey && this.#card) this.#add(places); else this.#write(places, new DOMRect(e.clientX, e.clientY));
    });
    this.#layer.addEventListener("wheel", (e) => { e.preventDefault(); hooks.wheel(e); }, { passive: false });
    const tick = () => { this.#draw(); requestAnimationFrame(tick); };
    tick();
  }

  /** 指している要素を、開発者ツールと同じ色で塗る。青は中身、緑は内側の余白、橙は外側の余白 */
  #show(hits: Hit[]) {
    fill(this.#aimed, hits, () => el("div", { className: "margin" }, el("div", { className: "padding" }, el("div", { className: "content" }))), (node, { box, scale, look }) => {
      const wide = (sides: readonly number[]) => sides.map((x) => `${x * scale}px`).join(" ");
      const [top, right, bottom, left] = look.margin.map((x) => x * scale) as [number, number, number, number];
      place(node, new DOMRect(box.x - left, box.y - top, box.width + left + right, box.height + top + bottom));
      node.style.borderWidth = wide(look.margin);
      const padding = node.firstElementChild;
      if (padding instanceof HTMLElement) padding.style.borderWidth = wide(look.padding);
    });
    const [hit, ...more] = hits;
    this.#name.hidden = !hit;
    if (!hit) return;
    this.#name.replaceChildren(...more.length ? [el("b", {}, `${hits.length} か所`)] : [el("b", {}, hit.look.name), el("span", {}, hit.look.size)]);
    const top = Math.min(...hits.map(({ box }) => box.top));
    const under = top < 44;
    this.#name.classList.toggle("under", under);
    this.#name.style.translate = `${Math.max(6, Math.min(innerWidth - this.#name.offsetWidth - 6, Math.min(...hits.map(({ box }) => box.left))))}px ${under ? Math.max(...hits.map(({ box }) => box.bottom)) + 8 : top - this.#name.offsetHeight - 8}px`;
  }

  turn(mode: Mode | null) {
    this.mode = mode;
    this.#layer.hidden = !mode;
    this.#show([]);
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
    this.#places = [];
  }

  #draw() {
    const stage = this.#hooks.stage();
    const lit = [...this.lit, ...this.#places.map((x) => ({ spot: x, state: x.state }))];
    fill(this.#rings, lit.flatMap(({ spot, state }) => stage.boxes(spot, state)), () => el("div", { className: "box" }), place);
    const pins = this.#hooks.comments().flatMap((note, i) => { const [first] = note.places; const [box] = first ? stage.boxes(first, first.state) : []; return box ? [{ note, box, no: i + 1 }] : []; });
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
  #write(places: Place[], at: DOMRect) {
    const area = el("textarea", { placeholder: "コメント", ariaLabel: "コメント" });
    const why = el("p", { className: "why" });
    this.#open(() => at, "コメントを書く", async () => {
      const text = area.value.trim();
      if (!text) return;
      const sent = await this.#hooks.send({ id: crypto.randomUUID(), made: new Date().toISOString(), text, places: this.#places, steps: this.#hooks.stage().steps(this.#places[0]?.state ?? null) });
      if (sent) this.turn(null); else why.textContent = "保存できませんでした。dev server が動いているか確かめてください";
    }, el("small", {}), area, why, el("div", { className: "ends" }, button("やめる", () => this.close()), el("button", { className: "strong" }, "残す")));
    this.#add(places);
  }
  /** 同じコメントに付ける所を足す。もう一度選んだ所は外す */
  #add(places: Place[]) {
    const key = ({ state, at }: Place) => `${state} ${at.join()}`;
    const [old, next] = [new Set(this.#places.map(key)), new Set(places.map(key))];
    const left = [...this.#places.filter((x) => !next.has(key(x))), ...places.filter((x) => !old.has(key(x)))];
    if (left.length) this.#places = left;
    const small = this.#card?.root.querySelector("small");
    if (small) small.textContent = names(this.#places);
  }
  read(note: Comment) {
    const area = el("textarea", { placeholder: "返信", ariaLabel: "返信", rows: 1 });
    const send = async (change: CommentChange) => { if (await this.#hooks.send(change)) this.close(); };
    const [first] = note.places;
    this.#open(() => (first && this.#hooks.stage().boxes(first, first.state)[0]) ?? new DOMRect(innerWidth / 2, innerHeight / 3), "コメント", () => {
      const reply = area.value.trim();
      if (reply) void send({ id: note.id, reply });
    },
      el("small", {}, names(note.places)), el("p", {}, note.text),
      ...(note.replies ?? []).map(({ by, text }) => el("p", { className: by }, el("small", {}, by === "agent" ? "agent" : "返信"), text)),
      area, el("div", { className: "ends" }, button("消す", () => void send({ id: note.id, gone: true })), button(note.done ? "まだ終わっていない" : "対応済み", () => void send({ id: note.id, done: !note.done })), el("button", { className: "strong" }, "返信")));
    this.#places = note.places;
  }
}

const names = (places: Place[]) => places.length > 1 ? `${places.length} か所: ${places.map(({ label }) => label).join("、")}` : places[0]?.label ?? "";
const place = (node: HTMLElement, { x, y, width, height }: DOMRect) => {
  node.style.translate = `${x}px ${y}px`;
  node.style.width = `${width}px`;
  node.style.height = `${height}px`;
};
/** 要る数だけ要素をそろえて、1つずつ直す */
function fill<T>(root: HTMLElement, items: T[], make: () => HTMLElement, set: (node: HTMLElement, item: T) => void) {
  while (root.childElementCount > items.length) root.lastElementChild?.remove();
  while (root.childElementCount < items.length) root.append(make());
  items.forEach((item, i) => { const node = root.children[i]; if (node instanceof HTMLElement) set(node, item); });
}
