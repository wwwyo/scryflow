// 機能ごとに、画面を1枚の図に並べる。操作する順に右へ並べ、端まで来たら次の段へ折り返す。枝分かれした先と、返事だけを替えた物は下の段に置く。
import type { Board, Tile } from "./board.ts";
import { Camera } from "./camera.ts";
import { el, find, hitIn, spotOf, within } from "./dom.ts";
import { empty, failing, MADE, type Edit } from "./reply.ts";
import { scrolled, show } from "./snapshot.ts";
import type { Hit, Stage } from "./pointing.ts";
import { button, tool } from "./ui.ts";
import type { Exchange, Frame, Spot } from "./types.ts";

interface Card extends Tile { root: HTMLElement; x: number; y: number; /** 中身を出し終えた記録の時刻 */ shown?: number; /** つながる元の、押した所 */ source?: DOMRect }
export interface Actions {
  open(frame: Frame): void;
  /** その枠から分けたフローを作る。まだフローになっていない枠なら、そこまでをフローにする */
  name(tile: Tile): void;
  remove(tile: Tile): void;
  edit(frame: Frame, edit: Edit): void;
  /** まだ無い画面を押した */
  todo(tile: Tile): void;
  /** 左の欄の幅。隠れない所に図を出す */
  inset(): number;
}
/** 枠と枠の間（画面での px） */
const GAP = { x: 52, y: 58 };
/** 上と下の道具に隠れない所（画面での px） */
const [TOP, BOTTOM] = [98, 56];
/** 機能と機能の間（画面での px） */
const BETWEEN = { x: 40, y: 40 };
/** 図を全部見せる時の倍率。小さい方は、何の画面かが分かる所で止める */
const [LEAST, MOST] = [0.075, 0.6];
/** 続けて描く時間（ms） */
const BREATH = 12;
const SVG = "http://www.w3.org/2000/svg";

export class Overview implements Stage {
  readonly root = el("div", { className: "overview", tabIndex: -1 });
  readonly #world = el("div", { className: "world" });
  readonly #lines = document.createElementNS(SVG, "svg");
  readonly #rings = document.createElementNS(SVG, "svg");
  readonly #zoom = el("output", { ariaLabel: "倍率" });
  readonly #camera: Camera;
  readonly #act: Actions;
  #cards: Card[] = [];
  /** その枠の次の枠。始まりの枠は "" の下に置く */
  #next = new Map<string, Card[]>();
  #blocks: { root: HTMLElement; id: string; x: number; y: number }[] = [];
  #now: string | null = null;
  /** 明るく見せる枠。null なら全部 */
  #bright: Set<string> | null = null;
  #filling = 0;

  constructor(act: Actions) {
    this.#act = act;
    this.#lines.classList.add("lines");
    this.#rings.classList.add("lines");
    this.root.append(this.#lines, this.#world, this.#rings,
      el("div", { className: "corner bottom float" },
        tool("less", "縮める", () => this.zoom(1 / 1.25), { key: "−" }), this.#zoom, tool("more", "広げる", () => this.zoom(1.25), { key: "+" }), tool("whole", "全体", () => this.whole(), { key: "0" })));
    this.#camera = new Camera(this.root, () => this.#moved());
    this.root.addEventListener("scroll", () => this.root.scrollTo(0, 0));
    this.root.addEventListener("click", (e) => { if (this.#camera.dragged && e.detail) { e.preventDefault(); e.stopPropagation(); } }, true);
    this.root.addEventListener("focusin", (e) => {
      const card = this.#cards.find(({ root }) => e.target instanceof Node && root.contains(e.target));
      if (card && e.target instanceof Element && e.target.matches(":focus-visible")) void this.#camera.glide(this.#centered(card));
    });
  }
  draw({ blocks, tiles, now }: Board) {
    this.#now = now;
    // iframe は動かすと中身が消えるので、残る枠は置いたままにする
    const old = new Map(this.#cards.map((card) => [card.id, card]));
    this.#cards = tiles.map((tile) => {
      const kept = old.get(tile.id);
      const card = Object.assign(kept ?? { root: el("section"), x: 0, y: 0 }, { source: undefined }, tile);
      old.delete(tile.id);
      this.#dress(card);
      if (!kept) this.#world.append(card.root);
      return card;
    });
    for (const { root } of old.values()) root.remove();
    for (const { root } of this.#blocks) root.remove();
    this.#blocks = blocks.map(({ id, title }) => ({ id, root: el("h2", { className: "block" }, title), x: 0, y: 0 }));
    this.#world.append(...this.#blocks.map(({ root }) => root));
    const known = new Set(tiles.map(({ id }) => id));
    this.#next = Map.groupBy(this.#cards, ({ from }) => from && known.has(from) ? from : "");
    this.#place();
    this.focus(this.#bright);
    void this.#fill();
  }
  focus(bright: Set<string> | null) {
    this.#bright = bright;
    for (const { id, root } of this.#cards) root.classList.toggle("dim", Boolean(bright && !bright.has(id)));
    this.#moved();
  }
  /** 枠の中身を、今の画面から順に、止まらないよう少しずつ出す */
  async #fill() {
    const turn = ++this.#filling;
    let until = performance.now() + BREATH;
    for (const card of [...this.#cards].sort((a, b) => Number(b.id === this.#now) - Number(a.id === this.#now))) {
      const { frame, root } = card;
      const stage = root.querySelector<HTMLElement>(".stage");
      if (!frame || !stage || card.shown === frame.made) continue;
      stage.replaceChildren();
      // 今の画面は、今のスクロールの位置から引く
      show(stage, card.id === this.#now && frame.page === location.pathname ? { ...frame, scroll: scrolled() } : frame);
      card.shown = frame.made;
      if (performance.now() < until) continue;
      await new Promise(requestAnimationFrame);
      if (!this.root.isConnected || turn !== this.#filling) return;
      until = performance.now() + BREATH;
    }
    await new Promise(requestAnimationFrame);
    this.#aim();
  }
  /** 押した所を、今出ている枠の中で探す */
  #aim() {
    for (const card of this.#cards) {
      const from = card.from && this.#cards.find(({ id }) => id === card.from);
      const doc = from ? from.root.querySelector("iframe")?.contentDocument : null;
      const at = doc && card.at?.length ? find(card.at, doc)?.getBoundingClientRect() : undefined;
      card.source = from && at?.width && at.bottom > 0 && at.top < from.size.h ? at : undefined;
    }
    this.#moved();
  }

  zoom(by: number) { this.#camera.zoom(by); }
  /** その状態が画面いっぱいになる位置。本物の画面と重なる */
  over(id: string) {
    const card = this.#cards.find((x) => x.id === id);
    if (!card) return;
    const z = innerWidth / card.size.w;
    return { x: -card.x * z, y: -card.y * z, z };
  }
  from(id: string) { const pose = this.over(id); if (pose) this.#camera.set(pose); }
  async into(id: string) { const pose = this.over(id); if (pose) await this.#camera.glide(pose); }
  whole(now = false) {
    this.#place();
    if (!this.#cards.length) return;
    const { w, h } = this.#camera.size;
    const { clientHeight } = this.root;
    const { left, width } = this.#room();
    const z = Math.max(LEAST, Math.min(MOST, this.#fit(w, h)));
    // 入り切らない時は、今の画面が見える所を出す
    const live = this.#cards.find(({ id }) => id === this.#now);
    const [free, tall] = [clientHeight - h * z, live ? clientHeight / 2 - (live.y + live.size.h / 2) * z : 0];
    const pose = { x: Math.max(left + 24, left + (width - w * z) / 2), y: free > TOP + BOTTOM ? Math.max(TOP, (free + TOP - BOTTOM) / 2) : Math.min(TOP, Math.max(clientHeight - BOTTOM - h * z, tall)), z };
    if (now) this.#camera.set(pose);
    else void this.#camera.glide(pose);
  }
  #room() { const left = this.#act.inset(); return { left, width: this.root.clientWidth - left }; }
  #fit(w: number, h: number) { return Math.min((this.#room().width - 72) / w, (this.root.clientHeight - TOP - BOTTOM) / h); }
  #centered({ size, x, y }: Card) {
    const { left, width } = this.#room();
    const z = Math.min((width * 0.8) / size.w, (this.root.clientHeight * 0.72) / size.h);
    return { x: left + width / 2 - (x + size.w / 2) * z, y: this.root.clientHeight / 2 - (y + size.h / 2) * z, z };
  }

  /** 何枚で折り返すと、いちばん大きく見えるかを選ぶ */
  #place() {
    let best = { z: 1, columns: 1, score: 0 };
    for (let columns = Math.min(24, this.#cards.length); columns > 0; columns--) {
      // 見出しと線は画面での大きさが変わらないので、間は倍率から決める
      let z = 0.2;
      for (let i = 0; i < 6; i++) {
        const { w, h } = this.#arrange(columns, z);
        // 全部入らない時は、横だけ入れて縦に動かして見る
        z = Math.min(MOST, Math.max(this.#fit(w, h), Math.min(LEAST, this.#fit(w, 0))));
      }
      // 少しの差なら、折り返しの少ない方が読みやすい
      if (z > best.score) best = { z, columns, score: z * 1.15 };
    }
    this.#camera.size = this.#arrange(best.columns, best.z);
    for (const { root, x, y } of [...this.#cards, ...this.#blocks]) root.style.translate = `${x}px ${y}px`;
  }
  #arrange(columns: number, z: number) {
    const cell = { w: Math.max(1, ...this.#cards.map(({ size }) => size.w)), h: Math.max(1, ...this.#cards.map(({ size }) => size.h)) };
    const [stepX, stepY] = [cell.w + GAP.x / z, cell.h + GAP.y / z];
    /** 機能1つの中を、左上から並べる */
    const lay = (block: string) => {
      const cards: Card[] = [];
      let [row, right] = [0, 0];
      /** 続けてする操作を1列に並べ、そこから分かれた物を下に続ける */
      const run = (first: Card, start: number) => {
        const apart: [Card, number][] = [];
        let column = start;
        for (let card: Card | undefined = first; card;) {
          cards.push(Object.assign(card, { x: column * stepX, y: row * stepY }));
          right = Math.max(right, column);
          const after: Card[] = this.#next.get(card.id) ?? [];
          const [on, ...others]: (Card | undefined)[] = after.filter(({ reply }) => !reply);
          const [here, aside] = [column, Math.min(column + 1, columns - 1)];
          apart.push(...after.filter((x) => x !== on).map((x): [Card, number] => [x, others.includes(x) ? aside : here]));
          card = on;
          if (on && ++column >= columns) { column = 0; row++; }
        }
        row++;
        for (const [card, at] of apart) run(card, at);
      };
      for (const card of this.#next.get("") ?? []) if (card.block === block) run(card, 0);
      return { cards, w: right * stepX + cell.w, h: Math.max(0, row - 1) * stepY + cell.h };
    };
    // 機能を左から置き、幅に入らなければ下へ送る
    const wide = columns * stepX;
    let [x, y, tall, width] = [0, 0, 0, 0];
    for (const block of this.#blocks) {
      const { cards, w, h } = lay(block.id);
      if (x && x + w > wide) { x = 0; y += tall + (GAP.y + BETWEEN.y) / z; tall = 0; }
      for (const card of cards) { card.x += x; card.y += y; }
      Object.assign(block, { x, y });
      width = Math.max(width, x + w);
      x += w + (GAP.x + BETWEEN.x) / z;
      tall = Math.max(tall, h);
    }
    return { w: width, h: y + tall };
  }

  /** 枠の見出しと道具を、今の中身に合わせる */
  #dress(card: Card) {
    const { root, id, size, frame, head, label, kind, wrong } = card;
    const act = this.#act;
    root.className = ["card", kind, id === this.#now ? "now" : "", wrong ? "wrong" : "", frame ? "" : "bare"].filter(Boolean).join(" ");
    root.style.setProperty("--w", `${size.w}px`);
    root.style.setProperty("--h", `${size.h}px`);
    root.dataset.id = id;
    const stage = root.querySelector(".stage") ?? el("div", { className: "stage" });
    if (!stage.parentNode) root.append(stage);
    for (const node of [...root.children]) if (node !== stage) node.remove();
    root.prepend(el("header", { title: head && head !== label ? `${head}: ${label}` : label }, el("b", {}, head ?? label), ...head && head !== label ? [el("span", {}, label)] : []));
    if (!frame) root.append(el("p", { className: "blank" }, kind === "todo" ? label : ""));
    root.append(el("button", { type: "button", className: "face", ariaLabel: `${label} を開く`, onclick: () => { if (frame) act.open(frame); else act.todo(card); } }));
    if (wrong) root.append(el("p", { className: "why tag" }, wrong));
    if (frame) root.append(el("div", { className: "acts" },
      kind === "draft" ? tool("check", "ここまでをフローにする", () => act.name(card), { className: "float" }) : tool("fork", "ここから分ける", () => act.name(card), { className: "float" }),
      ...frame.exchanges.length ? [tool("swap", "返事を替える", () => this.#edit(frame), { className: "float" })] : [],
      ...kind === "draft" ? [tool("remove", "消す", () => act.remove(card), { className: "float" })] : []));
  }

  #moved() {
    const { x, y, z } = this.#camera.pose;
    this.#world.style.transform = `translate(${x}px, ${y}px) scale(${z})`;
    this.#world.style.setProperty("--z", String(z));
    this.#zoom.textContent = `${Math.round(z * 100)}%`;
    this.#lines.replaceChildren(...this.#cards.flatMap((card) => this.#line(card)));
    this.#rings.replaceChildren(...this.#cards.flatMap((card) => this.#ring(card)));
  }
  /** 押した所の高さから次の画面へ、角を丸めた線を引く */
  #line({ id, size, from: before, reply, kind, x, y, source }: Card): SVGElement[] {
    const from = before && this.#cards.find((card) => card.id === before);
    if (!from) return [];
    const { pose } = this.#camera;
    const at = (px: number, py: number): Point => [px * pose.z + pose.x, py * pose.z + pose.y];
    const [bx, by] = at(x, y + size.h / 2);
    const [ax, ay] = reply ? at(from.x, from.y + from.size.h * 0.85) : at(from.x + from.size.w, from.y + (source ? Math.min(from.size.h, Math.max(0, (source.top + source.bottom) / 2)) : from.size.h / 2));
    const dim = this.#bright && !this.#bright.has(id) ? " dim" : "";
    const lane = bx - (reply ? 18 : 24);
    const end: Point[] = [[lane, by], [bx - 4, by]];
    // 折り返す時は、段の間を通って左へ戻る
    const between = at(0, y)[1] - GAP.y + 10;
    const way: Point[] = reply || lane > ax ? [[ax, ay], [lane, ay], ...end] : [[ax, ay], [ax + 16, ay], [ax + 16, between], [lane, between], ...end];
    return [draw("path", { class: `line${reply || kind !== "flow" ? " dashed" : ""}${dim}`, d: rounded(way) }), draw("path", { class: `line${dim}`, d: `M${bx - 9},${by - 5} L${bx - 4},${by} l-5,5` })];
  }
  /** 押した所の囲み */
  #ring({ id, from: before, source }: Card): SVGElement[] {
    const from = before && source && this.#cards.find((card) => card.id === before);
    if (!from || this.#bright && !this.#bright.has(id)) return [];
    const { x, y, width, height } = this.#onScreen(from, source);
    return [draw("rect", { class: "ring", x, y, width, height })];
  }

  // ---- 指す
  pick(x: number, y: number): Hit | null {
    const { pose } = this.#camera;
    const card = this.#cards.findLast(({ size, ...at }) => inside((x - pose.x) / pose.z - at.x, (y - pose.y) / pose.z - at.y, size));
    const doc = card?.root.querySelector("iframe")?.contentDocument;
    const node = doc && hitIn(doc, (x - pose.x) / pose.z - card.x, (y - pose.y) / pose.z - card.y);
    return node && card ? this.#hit(card, node) : null;
  }
  #hit(card: Card, node: Element): Hit {
    return { ...spotOf(node, card.frame?.page ?? ""), state: card.id, scale: this.#camera.pose.z, box: this.#onScreen(card, clipped(node.getBoundingClientRect(), card.size)) };
  }
  sweep(area: DOMRect): Hit[] {
    const { pose } = this.#camera;
    return this.#cards.flatMap((card) => {
      const doc = card.root.querySelector("iframe")?.contentDocument;
      const inner = clipped(new DOMRect((area.x - pose.x) / pose.z - card.x, (area.y - pose.y) / pose.z - card.y, area.width / pose.z, area.height / pose.z), card.size);
      return doc && inner.width > 0 && inner.height > 0 ? within(doc, inner).map((node) => this.#hit(card, node)) : [];
    });
  }
  boxes(spot: Spot, state?: string | null) {
    const only = state ? this.#cards.filter(({ id }) => id === state) : [];
    return (only.length ? only : this.#cards).flatMap((card) => {
      const box = this.#has(card, spot)?.getBoundingClientRect();
      const { w, h } = card.size;
      if (!box || box.bottom < 8 || box.top > h - 8 || box.right < 0 || box.left > w) return only.length ? [this.#onScreen(card, new DOMRect(w - 40, 40))] : [];
      return [this.#onScreen(card, clipped(box, card.size))];
    });
  }
  steps(state: string | null) { return this.#cards.find(({ id }) => id === state)?.frame?.steps.map(({ label }) => label) ?? []; }
  #onScreen({ x, y }: Card, box: DOMRect) {
    const { pose } = this.#camera;
    return new DOMRect((x + box.x) * pose.z + pose.x, (y + box.y) * pose.z + pose.y, box.width * pose.z, box.height * pose.z);
  }
  #has({ frame, root }: Card, spot: Spot) {
    const doc = (!spot.page || frame?.page === spot.page) && root.querySelector("iframe")?.contentDocument;
    const node = doc ? find(spot.at, doc) : null;
    return node?.getBoundingClientRect().width ? node : null;
  }
  /** その要素のある枠を真ん中に出す。枠の中も、要素が見える所まで動かす */
  bring(spot: Spot, state?: string | null) {
    const only = state && this.#cards.find(({ id }) => id === state);
    const cards = only ? [only] : this.#cards.filter((card) => this.#has(card, spot));
    for (const card of cards) {
      const node = this.#has(card, spot);
      const box = node?.getBoundingClientRect();
      if (box && (box.top < 0 || box.bottom > card.size.h)) node?.scrollIntoView({ block: "center", behavior: "instant" });
    }
    this.#aim();
    if (cards[0]) void this.#camera.glide(this.#centered(cards[0]));
  }
  /** 枠をまとめて真ん中に出す */
  gather(ids: Set<string>) {
    const cards = this.#cards.filter(({ id }) => ids.has(id));
    if (!cards.length) return;
    const [x, y] = [Math.min(...cards.map((c) => c.x)), Math.min(...cards.map((c) => c.y))];
    const [w, h] = [Math.max(...cards.map((c) => c.x + c.size.w)) - x, Math.max(...cards.map((c) => c.y + c.size.h)) - y];
    const { left, width } = this.#room();
    const z = Math.min(MOST, (width - 72) / w, (this.root.clientHeight - TOP - BOTTOM) / h);
    void this.#camera.glide({ x: left + width / 2 - (x + w / 2) * z, y: TOP + (this.root.clientHeight - TOP - BOTTOM) / 2 - (y + h / 2) * z, z });
  }
  /** 枠1つを大きく出す */
  one(id: string) { const card = this.#cards.find((x) => x.id === id); if (card) void this.#camera.glide(this.#centered(card)); }
  wheel(e: WheelEvent) { this.root.dispatchEvent(new WheelEvent("wheel", e)); }

  /** 返事を替えて、別の状態を作る */
  #edit(frame: Frame) {
    const area = el("textarea", { spellcheck: false, ariaLabel: "返事の中身" });
    const code = el("input", { type: "number", min: "200", max: "599", ariaLabel: "ステータス" });
    const pick = el("select", { ariaLabel: "替える通信" }, ...frame.exchanges.map(({ method, url }, i) => el("option", { value: String(i) }, `${method} ${new URL(url).pathname}`)));
    const chosen = () => frame.exchanges[Number(pick.value)] as Exchange;
    const why = el("p", { className: "why" });
    const dialog = el("dialog", { className: "float", ariaLabel: "返事を替える" });
    let label = "返事を書き換えた";
    let how: Edit["make"] = null;
    const load = async () => {
      const { reply } = chosen();
      const text = reply.kind === "response" ? await reply.body.text() : "";
      code.value = String(reply.kind === "response" ? reply.status : 200);
      try { area.value = JSON.stringify(JSON.parse(text), null, 2); } catch { area.value = text; }
      label = "返事を書き換えた";
      how = null;
      why.textContent = "";
    };
    const make = (reply: Edit["reply"]) => { dialog.close(); this.#act.edit(frame, { target: chosen(), reply, label, make: how }); };
    const preset = (name: string, kind: "empty" | "error", status: string, change: (text: string) => string) => button(name, () => {
      try { area.value = change(area.value); } catch { why.textContent = "JSON ではないので、中身を直接書き換えてください"; return; }
      code.value = status;
      label = MADE[kind];
      how = kind;
    });
    pick.onchange = load;
    area.oninput = code.oninput = () => { label = "返事を書き換えた"; how = null; };
    dialog.append(
      el("h2", {}, "返事を替えて、別の状態を作る"), pick,
      el("div", { className: "presets" }, preset("空にする", "empty", "200", empty), preset("エラーにする", "error", "500", failing), button("届かないままにする", () => { label = MADE.none; how = "none"; make({ kind: "waiting" }); })),
      area, el("label", {}, "ステータス ", code), why,
      el("div", { className: "ends" }, button("やめる", () => dialog.close()), button("この返事で残す", () => make({ kind: "text", status: Number(code.value), text: area.value }), "strong")));
    dialog.onclose = () => dialog.remove();
    this.root.append(dialog);
    dialog.showModal();
    void load();
  }
}

const inside = (x: number, y: number, { w, h }: { w: number; h: number }) => x >= 0 && y >= 0 && x <= w && y <= h;
type Point = [x: number, y: number];
/** 折れ線の角を丸める */
const rounded = (points: Point[]) => points.map(([x, y], i) => {
  const [before, after] = [points[i - 1], points[i + 1]];
  if (!before) return `M${x},${y}`;
  if (!after) return `L${x},${y}`;
  const toward = ([px, py]: Point) => {
    const far = Math.hypot(px - x, py - y) || 1;
    const r = Math.min(10, far / 2) / far;
    return `${x + (px - x) * r},${y + (py - y) * r}`;
  };
  return `L${toward(before)} Q${x},${y} ${toward(after)}`;
}).join(" ");
/** 枠からはみ出さない所だけ */
const clipped = ({ left, top, right, bottom }: DOMRect, { w, h }: { w: number; h: number }) => {
  const [x, y] = [Math.max(0, left), Math.max(0, top)];
  return new DOMRect(x, y, Math.min(w, right) - x, Math.min(h, bottom) - y);
};
const draw = (tag: string, attributes: Record<string, string | number>) => {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, String(v));
  return node;
};
