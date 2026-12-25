// 残した状態を1枚の図に並べる。操作した順に右へ並べ、端まで来たら次の段へ折り返す。枝分かれした先と、返事だけを替えた物は下の段に置く。
import { Camera } from "./camera.ts";
import { el, find, hitIn, spotOf } from "./dom.ts";
import { empty, failing, type Edit } from "./reply.ts";
import { scrolled, show } from "./snapshot.ts";
import type { Hit, Stage } from "./pointing.ts";
import { button, tool } from "./ui.ts";
import type { Exchange, Frame, Spot } from "./types.ts";

interface Card { frame: Frame; root: HTMLElement; x: number; y: number; /** つながる元の、押した所 */ source?: DOMRect }
export interface Scene { frames: Frame[]; /** 今の画面が、どの枠か */ now: string | null }
export interface Actions {
  open(frame: Frame): void;
  remove(frame: Frame): void;
  edit(frame: Frame, edit: Edit): void;
  retake(): void;
  clear(): void;
  close(): void;
  /** 枠の中身を全部出し終えた */
  shown(): void;
  /** 左の欄の幅。隠れない所に図を出す */
  inset(): number;
}
/** 2回押した時だけ行う */
const twice = (label: string, sure: string, act: () => void) => {
  const node = button(label, () => {
    if (node.textContent === sure) { act(); return; }
    node.textContent = sure;
    setTimeout(() => { node.textContent = label; }, 3000);
  });
  return node;
};
/** 枠と枠の間（画面での px） */
const GAP = { x: 52, y: 66 };
/** 上と下の道具に隠れない所（画面での px） */
const [TOP, BOTTOM] = [100, 76];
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
  #scene: Scene = { frames: [], now: null };

  constructor(act: Actions) {
    this.#act = act;
    this.#lines.classList.add("lines");
    this.#rings.classList.add("lines");
    const menu = el("div", { className: "menu float", popover: "auto" }, button("全部撮り直す", act.retake), twice("全部消す", "本当に消す", act.clear));
    this.root.append(this.#lines, this.#world, this.#rings,
      el("div", { className: "corner top float" }, tool("menu", "ほかの操作", () => menu.togglePopover())), menu,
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
  draw(scene: Scene) {
    this.#scene = scene;
    this.#cards = scene.frames.map((frame) => ({ frame, root: this.#card(frame), x: 0, y: 0 }));
    this.#world.replaceChildren(...this.#cards.map(({ root }) => root));
    const known = new Set(scene.frames.map(({ id }) => id));
    this.#next = Map.groupBy(this.#cards, ({ frame: { link } }) => link && known.has(link.from) ? link.from : "");
    this.#place();
    void this.#fill();
  }
  /** 枠の中身を、今の画面から順に、止まらないよう少しずつ出す */
  async #fill() {
    const { now } = this.#scene;
    let until = performance.now() + BREATH;
    for (const card of [...this.#cards].sort((a, b) => Number(b.frame.id === now) - Number(a.frame.id === now))) {
      const { frame, root } = card;
      const stage = root.querySelector<HTMLElement>(".stage");
      // 今の画面は、今のスクロールの位置から引く
      if (stage) show(stage, frame.id === now && frame.page === location.pathname ? { ...frame, scroll: scrolled() } : frame);
      if (performance.now() < until) continue;
      await new Promise(requestAnimationFrame);
      if (!this.root.isConnected) return;
      until = performance.now() + BREATH;
    }
    await new Promise(requestAnimationFrame);
    this.#aim();
    this.#act.shown();
  }
  /** 押した所を、今出ている枠の中で探す */
  #aim() {
    for (const card of this.#cards) {
      const { link } = card.frame;
      const from = link && this.#cards.find(({ frame }) => frame.id === link.from);
      const doc = from?.root.querySelector("iframe")?.contentDocument;
      const at = doc && link?.kind === "step" ? find(link.steps.at(-1)?.at ?? [], doc)?.getBoundingClientRect() : undefined;
      card.source = from && at?.width && at.bottom > 0 && at.top < from.frame.size.h ? at : undefined;
    }
    this.#moved();
  }

  zoom(by: number) { this.#camera.zoom(by); }
  /** その状態が画面いっぱいになる位置。本物の画面と重なる */
  over(id: string) {
    const card = this.#cards.find(({ frame }) => frame.id === id);
    if (!card) return;
    const z = innerWidth / card.frame.size.w;
    return { x: -card.x * z, y: -card.y * z, z };
  }
  from(id: string) { const pose = this.over(id); if (pose) this.#camera.set(pose); }
  async into(id: string) { const pose = this.over(id); if (pose) await this.#camera.glide(pose); }
  whole(now = false) {
    this.#place();
    const { w, h } = this.#camera.size;
    const { clientHeight } = this.root;
    const { left, width } = this.#room();
    const z = Math.max(LEAST, Math.min(MOST, this.#fit(w, h)));
    // 入り切らない時は、今の画面が見える所を出す
    const live = this.#cards.find(({ frame }) => frame.id === this.#scene.now);
    const [free, tall] = [clientHeight - h * z, live ? clientHeight / 2 - (live.y + live.frame.size.h / 2) * z : 0];
    const pose = { x: Math.max(left + 24, left + (width - w * z) / 2), y: free > TOP + BOTTOM ? Math.max(TOP, (free + TOP - BOTTOM) / 2) : Math.min(TOP, Math.max(clientHeight - BOTTOM - h * z, tall)), z };
    if (now) this.#camera.set(pose);
    else void this.#camera.glide(pose);
  }
  #room() { const left = this.#act.inset(); return { left, width: this.root.clientWidth - left }; }
  #fit(w: number, h: number) { return Math.min((this.#room().width - 72) / w, (this.root.clientHeight - TOP - BOTTOM) / h); }
  #centered({ frame, x, y }: Card) {
    const { left, width } = this.#room();
    const z = Math.min((width * 0.8) / frame.size.w, (this.root.clientHeight * 0.72) / frame.size.h);
    return { x: left + width / 2 - (x + frame.size.w / 2) * z, y: this.root.clientHeight / 2 - (y + frame.size.h / 2) * z, z };
  }

  /** 何枚で折り返すと、いちばん大きく見えるかを選ぶ */
  #place() {
    let best = { z: 0, columns: 1, score: 0 };
    for (let columns = this.#cards.length; columns > 0; columns--) {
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
    for (const { root, x, y } of this.#cards) root.style.translate = `${x}px ${y}px`;
  }
  #arrange(columns: number, z: number) {
    const cell = { w: Math.max(1, ...this.#cards.map(({ frame }) => frame.size.w)), h: Math.max(1, ...this.#cards.map(({ frame }) => frame.size.h)) };
    const [stepX, stepY] = [cell.w + GAP.x / z, cell.h + GAP.y / z];
    let [row, right] = [0, 0];
    /** 続けてした操作を1列に並べ、そこから分かれた物を下に続ける */
    const run = (first: Card, start: number) => {
      const apart: [Card, number][] = [];
      let column = start;
      for (let card: Card | undefined = first; card;) {
        Object.assign(card, { x: column * stepX, y: row * stepY });
        right = Math.max(right, column);
        const after: Card[] = this.#next.get(card.frame.id) ?? [];
        const [on, ...others]: (Card | undefined)[] = after.filter(({ frame }) => frame.link?.kind === "step");
        const [here, aside] = [column, Math.min(column + 1, columns - 1)];
        apart.push(...after.filter((x) => x !== on).map((x): [Card, number] => [x, others.includes(x) ? aside : here]));
        card = on;
        if (on && ++column >= columns) { column = 0; row++; }
      }
      row++;
      for (const [card, at] of apart) run(card, at);
    };
    for (const card of this.#next.get("") ?? []) run(card, 0);
    return { w: right * stepX + cell.w, h: Math.max(0, row - 1) * stepY + cell.h };
  }

  #card(frame: Frame) {
    const { size, title, exchanges, link, page } = frame;
    const how = !link ? title : link.kind === "reply" ? link.label : link.steps.map(({ label }) => label).join(" → ");
    const moved = this.#scene.frames.find(({ id }) => id === link?.from)?.page !== page;
    const root = el("section", { className: frame.id === this.#scene.now ? "card now" : "card" },
      el("header", { title: how }, el("b", {}, `${this.#scene.frames.indexOf(frame) + 1}. ${how}`), ...moved && title !== (link ? how : page) ? [el("span", {}, link ? title : page)] : []),
      el("div", { className: "stage" }),
      el("button", { type: "button", className: "face", ariaLabel: `${how} を開く`, onclick: () => this.#act.open(frame) }),
      el("div", { className: "acts" },
        ...exchanges.length ? [tool("swap", "返事を替える", () => this.#edit(frame), { className: "float" })] : [],
        tool("remove", "消す", () => this.#act.remove(frame), { className: "float" })));
    root.style.setProperty("--w", `${size.w}px`);
    root.style.setProperty("--h", `${size.h}px`);
    root.dataset.id = frame.id;
    return root;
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
  #line({ frame: { size, link }, x, y, source }: Card): SVGElement[] {
    const from = link && this.#cards.find(({ frame }) => frame.id === link.from);
    if (!from) return [];
    const { pose } = this.#camera;
    const at = (px: number, py: number): Point => [px * pose.z + pose.x, py * pose.z + pose.y];
    const reply = link.kind === "reply";
    const [bx, by] = at(x, y + size.h / 2);
    const [ax, ay] = reply ? at(from.x, from.y + from.frame.size.h * 0.85) : at(from.x + from.frame.size.w, from.y + (source ? Math.min(from.frame.size.h, Math.max(0, (source.top + source.bottom) / 2)) : from.frame.size.h / 2));
    const lane = bx - (reply ? 18 : 24);
    const end: Point[] = [[lane, by], [bx - 4, by]];
    // 折り返す時は、段の間を通って左へ戻る
    const between = at(0, y)[1] - GAP.y + 12;
    const way: Point[] = reply || lane > ax ? [[ax, ay], [lane, ay], ...end] : [[ax, ay], [ax + 16, ay], [ax + 16, between], [lane, between], ...end];
    return [draw("path", { class: reply ? "line dashed" : "line", d: rounded(way) }), draw("path", { class: "line", d: `M${bx - 9},${by - 5} L${bx - 4},${by} l-5,5` })];
  }
  /** 押した所の囲み */
  #ring({ frame: { link }, source }: Card): SVGElement[] {
    const from = link && source && this.#cards.find(({ frame }) => frame.id === link.from);
    if (!from) return [];
    const { x, y, width, height } = this.#onScreen(from, source);
    return [draw("rect", { class: "ring", x: x - 3, y: y - 3, width: width + 6, height: height + 6, rx: 6 })];
  }

  // ---- 指す
  pick(x: number, y: number): Hit | null {
    const { pose } = this.#camera;
    const card = this.#cards.findLast(({ frame: { size }, ...at }) => inside((x - pose.x) / pose.z - at.x, (y - pose.y) / pose.z - at.y, size));
    const doc = card?.root.querySelector("iframe")?.contentDocument;
    const node = doc && hitIn(doc, (x - pose.x) / pose.z - card.x, (y - pose.y) / pose.z - card.y);
    return node ? { ...spotOf(node, card.frame.page), state: card.frame.id, box: this.#onScreen(card, within(node.getBoundingClientRect(), card.frame.size)) } : null;
  }
  boxes(spot: Spot, state?: string | null) {
    const only = state ? this.#cards.filter(({ frame }) => frame.id === state) : [];
    return (only.length ? only : this.#cards).flatMap((card) => {
      const box = this.#has(card, spot)?.getBoundingClientRect();
      const { w, h } = card.frame.size;
      if (!box || box.bottom < 8 || box.top > h - 8 || box.right < 0 || box.left > w) return only.length ? [this.#onScreen(card, new DOMRect(w - 40, 40))] : [];
      return [this.#onScreen(card, within(box, card.frame.size))];
    });
  }
  steps(state: string | null) { return this.#cards.find(({ frame }) => frame.id === state)?.frame.steps.map(({ label }) => label) ?? []; }
  #onScreen({ x, y }: Card, box: DOMRect) {
    const { pose } = this.#camera;
    return new DOMRect((x + box.x) * pose.z + pose.x, (y + box.y) * pose.z + pose.y, box.width * pose.z, box.height * pose.z);
  }
  #has({ frame, root }: Card, spot: Spot) {
    const doc = frame.page === spot.page && root.querySelector("iframe")?.contentDocument;
    const node = doc ? find(spot.at, doc) : null;
    return node?.getBoundingClientRect().width ? node : null;
  }
  count(spot: Spot) { return this.#cards.filter((card) => this.#has(card, spot)).length; }
  /** その要素のある枠を真ん中に出す。枠の中も、要素が見える所まで動かす */
  bring(spot: Spot, state?: string | null) {
    const only = state && this.#cards.find(({ frame }) => frame.id === state);
    const cards = only ? [only] : this.#cards.filter((card) => this.#has(card, spot));
    for (const card of cards) {
      const node = this.#has(card, spot);
      const box = node?.getBoundingClientRect();
      if (box && (box.top < 0 || box.bottom > card.frame.size.h)) node?.scrollIntoView({ block: "center", behavior: "instant" });
    }
    this.#aim();
    if (cards[0]) void this.#camera.glide(this.#centered(cards[0]));
  }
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
    const load = async () => {
      const { reply } = chosen();
      const text = reply.kind === "response" ? await reply.body.text() : "";
      code.value = String(reply.kind === "response" ? reply.status : 200);
      try { area.value = JSON.stringify(JSON.parse(text), null, 2); } catch { area.value = text; }
      label = "返事を書き換えた";
      why.textContent = "";
    };
    const make = (reply: Edit["reply"], named = label) => { dialog.close(); this.#act.edit(frame, { target: chosen(), reply, label: named }); };
    const preset = (name: string, named: string, status: string, change: (text: string) => string) => button(name, () => {
      try { area.value = change(area.value); } catch { why.textContent = "JSON ではないので、中身を直接書き換えてください"; return; }
      code.value = status;
      label = named;
    });
    pick.onchange = load;
    area.oninput = () => { label = "返事を書き換えた"; };
    dialog.append(
      el("h2", {}, "返事を替えて、別の状態を作る"), pick,
      el("div", { className: "presets" }, preset("空にする", "返事が空", "200", empty), preset("エラーにする", "返事がエラー", "500", failing), button("届かないままにする", () => make({ kind: "waiting" }, "返事が届かない"))),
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
const within = ({ left, top, right, bottom }: DOMRect, { w, h }: { w: number; h: number }) => {
  const [x, y] = [Math.max(0, left), Math.max(0, top)];
  return new DOMRect(x, y, Math.min(w, right) - x, Math.min(h, bottom) - y);
};
const draw = (tag: string, attributes: Record<string, string | number>) => {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, String(v));
  return node;
};
