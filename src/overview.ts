// 残した状態を1枚の図に並べる。操作で進んだ先は右へ、返事だけを替えた物は下へ置く。
import { Camera } from "./camera.ts";
import { el, find, hitIn, spotOf } from "./dom.ts";
import { empty, failing, type Edit } from "./reply.ts";
import { scrolled, show } from "./snapshot.ts";
import type { Hit, Stage } from "./pointing.ts";
import type { Shown } from "./story.ts";
import type { Exchange, Frame, Spot } from "./types.ts";

type Link = Shown["link"];
interface Card { frame: Frame; link: Link; root: HTMLElement; x: number; y: number; /** つながる元の、押した所 */ source?: DOMRect }
export interface Scene { shown: { frame: Frame; link: Link }[]; standing: Map<string, string>; /** 今の画面が、どの枠か */ now: string | null }
export interface Actions {
  open(frame: Frame): void;
  remove(frame: Frame): void;
  edit(frame: Frame, edit: Edit): void;
  retake(): void;
  clear(): void;
  close(): void;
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
const SVG = "http://www.w3.org/2000/svg";
const button = (label: string, onclick: () => void, className = "") => el("button", { type: "button", className, onclick }, label);

export class Overview implements Stage {
  readonly root = el("div", { className: "overview", tabIndex: -1 });
  readonly #world = el("div", { className: "world" });
  readonly #lines = document.createElementNS(SVG, "svg");
  readonly #camera: Camera;
  readonly #act: Actions;
  #cards: Card[] = [];
  #scene: Scene = { shown: [], standing: new Map(), now: null };

  /** tools は、帯の先頭に置く物 */
  constructor(act: Actions, ...tools: HTMLElement[]) {
    this.#act = act;
    this.#lines.classList.add("lines");
    const bar = el("div", { className: "bar float" }, ...tools,
      button("全体", () => this.whole()), button("−", () => this.#camera.zoom(1 / 1.5)), button("＋", () => this.#camera.zoom(1.5)),
      twice("全部消す", "本当に消す", act.clear), button("全部撮り直す", act.retake), button("閉じる", act.close, "strong"));
    this.root.append(this.#world, this.#lines, bar);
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
    this.#cards = scene.shown.map(({ frame, link }) => ({ frame, link, root: this.#card(frame, link), x: 0, y: 0 }));
    this.#world.replaceChildren(...this.#cards.map(({ root }) => root));
    this.#place();
    for (const card of this.#cards) {
      const { frame, root } = card;
      const stage = root.querySelector<HTMLElement>(".stage");
      // 今の画面は、今のスクロールの位置から引く
      if (stage) show(stage, frame.id === scene.now && frame.page === location.pathname ? { ...frame, scroll: scrolled() } : frame);
    }
    requestAnimationFrame(() => {
      for (const card of this.#cards) {
        const { link } = card;
        if (!link) continue;
        const from = this.#cards.find(({ frame }) => frame.id === link.from);
        const doc = from?.root.querySelector("iframe")?.contentDocument;
        const at = doc && link.kind === "step" ? find(link.steps.at(-1)?.at ?? [], doc)?.getBoundingClientRect() : undefined;
        if (from && at?.width && at.bottom > 0 && at.top < from.frame.size.h) card.source = at;
      }
      this.#moved();
    });
  }

  /** その状態が画面いっぱいになる位置。本物の画面と重なる */
  fill(id: string) {
    const card = this.#cards.find(({ frame }) => frame.id === id);
    if (!card) return;
    const z = innerWidth / card.frame.size.w;
    return { x: -card.x * z, y: -card.y * z, z };
  }
  from(id: string) { const pose = this.fill(id); if (pose) this.#camera.set(pose); }
  async into(id: string) { const pose = this.fill(id); if (pose) await this.#camera.glide(pose); }
  whole(now = false) {
    const { w, h } = this.#camera.size;
    const { clientHeight } = this.root;
    const { left, width } = this.#room();
    const z = this.#fit(w, h);
    const pose = { x: left + (width - w * z) / 2, y: Math.max(64, (clientHeight - h * z - 24) / 2), z };
    if (now) this.#camera.set(pose);
    else void this.#camera.glide(pose);
  }
  #room() { const left = this.#act.inset(); this.root.style.setProperty("--inset", `${left}px`); return { left, width: this.root.clientWidth - left }; }
  /** 枠が多い時は、読める大きさで止めて、動かして見る */
  #fit(w: number, h: number) { return Math.max(0.09, Math.min(0.6, (this.#room().width - 72) / w, (this.root.clientHeight - 150) / h)); }
  #centered({ frame, x, y }: Card) {
    const { left, width } = this.#room();
    const z = Math.min((width * 0.8) / frame.size.w, (this.root.clientHeight * 0.72) / frame.size.h);
    return { x: left + width / 2 - (x + frame.size.w / 2) * z, y: this.root.clientHeight / 2 - (y + frame.size.h / 2) * z, z };
  }

  /** 見出しと線は画面での大きさが変わらないので、間は全体を入れた時の倍率から決める */
  #place() {
    let z = 0.25;
    for (let i = 0; i < 6; i++) {
      const { w, h } = this.#arrange(56 / z, 62 / z);
      this.#camera.size = { w, h };
      z = this.#fit(w, h);
    }
    for (const { root, x, y } of this.#cards) root.style.translate = `${x}px ${y}px`;
  }
  #arrange(gapX: number, gapY: number) {
    let width = 0;
    const next = (id: string, kind: "step" | "reply") => this.#cards.filter(({ link }) => link?.from === id && link.kind === kind);
    const put = (card: Card, x: number, y: number): number => {
      Object.assign(card, { x, y });
      const { id, size } = card.frame;
      width = Math.max(width, x + size.w);
      let below = y;
      for (const child of next(id, "step")) below = put(child, x + size.w + gapX, below) + gapY;
      let bottom = Math.max(y + size.h, below - gapY);
      for (const child of next(id, "reply")) bottom = put(child, x, bottom + gapY);
      return bottom;
    };
    let y = 0;
    const known = new Set(this.#cards.map(({ frame }) => frame.id));
    for (const card of this.#cards) if (!card.link || !known.has(card.link.from)) y = put(card, 0, y) + gapY;
    return { w: Math.max(1, width), h: Math.max(1, y - gapY) };
  }

  #card(frame: Frame, link: Link) {
    const { size, title, exchanges } = frame;
    const tools = [...exchanges.length ? [button("返事を替える", () => this.#edit(frame))] : [], button("消す", () => this.#act.remove(frame))];
    const how = !link ? title : link.kind === "reply" ? link.label : link.steps.map(({ label }) => label).join(" → ");
    const root = el("section", { className: frame.id === this.#scene.now ? "card live" : "card" },
      el("header", {},
        el("div", { className: "name", title: how }, el("b", {}, how), el("span", {}, link ? title : frame.page)),
        el("div", { className: "tools" }, ...tools)),
      el("div", { className: "stage" }),
      el("button", { type: "button", className: "face", ariaLabel: `${title} を開く`, onclick: () => this.#act.open(frame) }));
    root.style.setProperty("--w", `${size.w}px`);
    root.style.setProperty("--h", `${size.h}px`);
    root.dataset.id = frame.id;
    return root;
  }

  #moved() {
    const { x, y, z } = this.#camera.pose;
    this.#world.style.transform = `translate(${x}px, ${y}px) scale(${z})`;
    this.#world.style.setProperty("--z", String(z));
    this.#lines.replaceChildren(...this.#cards.flatMap((card) => this.#line(card)));
  }
  /** 押した所の高さから次の画面へ、角を丸めた線を引く */
  #line({ frame: { size }, link, x, y, source }: Card): SVGElement[] {
    const from = link && this.#cards.find(({ frame }) => frame.id === link.from);
    if (!from) return [];
    const { pose } = this.#camera;
    const at = (px: number, py: number) => [px * pose.z + pose.x, py * pose.z + pose.y] as const;
    const reply = link.kind === "reply";
    const [bx, by] = at(x, y + size.h / 2);
    const [ax, ay] = reply ? at(from.x, from.y + from.frame.size.h * 0.85) : at(from.x + from.frame.size.w, from.y + (source ? Math.min(from.frame.size.h, Math.max(0, (source.top + source.bottom) / 2)) : from.frame.size.h / 2));
    const lane = reply ? bx - 18 : bx - 24;
    const r = Math.min(10, Math.abs(by - ay) / 2, Math.abs(lane - ax));
    const down = Math.sign(by - ay);
    const turn = Math.sign(lane - ax);
    const parts = [draw("path", { class: reply ? "line dashed" : "line", d: `M${ax},${ay} H${lane - r * turn} Q${lane},${ay} ${lane},${ay + r * down} V${by - r * down} Q${lane},${by} ${lane + r},${by} H${bx - 6}` }),
      draw("path", { class: "tip", d: `M${bx - 1},${by} l-8,-4.5 v9 z` })];
    if (source) {
      const [sx, sy] = at(from.x + source.left, from.y + source.top);
      parts.push(draw("rect", { class: "ring", x: sx - 3, y: sy - 3, width: source.width * pose.z + 6, height: source.height * pose.z + 6, rx: 5 }));
    }
    return parts;
  }

  // ---- 指す
  #standing(state: string) { return this.#scene.standing.get(state) ?? state; }
  pick(x: number, y: number): Hit | null {
    const { pose } = this.#camera;
    const card = this.#cards.findLast(({ frame: { size }, ...at }) => inside((x - pose.x) / pose.z - at.x, (y - pose.y) / pose.z - at.y, size));
    const doc = card?.root.querySelector("iframe")?.contentDocument;
    const node = doc && hitIn(doc, (x - pose.x) / pose.z - card.x, (y - pose.y) / pose.z - card.y);
    return node ? { ...spotOf(node, card.frame.page), state: card.frame.id, box: this.#onScreen(card, within(node.getBoundingClientRect(), card.frame.size)) } : null;
  }
  boxes(spot: Spot, state?: string | null) {
    const only = state ? this.#cards.filter(({ frame }) => frame.id === this.#standing(state)) : [];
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
    const only = state && this.#cards.find(({ frame }) => frame.id === this.#standing(state));
    const cards = only ? [only] : this.#cards.filter((card) => this.#has(card, spot));
    for (const card of cards) {
      const node = this.#has(card, spot);
      const box = node?.getBoundingClientRect();
      if (box && (box.top < 0 || box.bottom > card.frame.size.h)) node?.scrollIntoView({ block: "center", behavior: "instant" });
    }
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
