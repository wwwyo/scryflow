// フロー1本の画面を、順に右へ並べる。入らなければ次の段へ折り返す。
import { html, nothing, render } from "lit";
import type { Board, Tile } from "./board.ts";
import { Camera } from "./camera.ts";
import { el, find, hitIn, sleep, spotOf, textOf, within } from "./dom.ts";
import { show } from "./snapshot.ts";
import type { Hit, Stage } from "./pointing.ts";
import type { Paper } from "./flows.ts";
import { papers, prose } from "./spec.ts";
import { button, inBar, tool } from "./ui.ts";
import type { Frame, Spot } from "./types.ts";

interface Card extends Tile {
  root: HTMLElement;
  x: number;
  y: number;
  /** 中身を出し終えた記録 */ shown?: string;
  /** 前の画面の中の、押した所 */ source: DOMRect[];
}
export interface Actions {
  open(frame: Frame): void;
  /** まだ中身の無い枠を押した */
  bare(): void;
  /** 本物の画面の、今のページとスクロールの位置 */
  live(): { page: string; scroll: Frame["scroll"] };
  /** 広げた紙を読む */
  read(page: Paper): void;
  /** 枠の下の文を指した */
  mark(spots: (Spot & { state: string })[]): void;
  /** 本物の画面を出す所 */
  place(): DOMRect;
  /** 左と右の欄の幅。隠れない所に図を出す */
  inset(): { left: number; right: number };
}
/** 枠と枠の間（画面での px） */
const GAP = { x: 52, y: 56 };
/** 枠の下の要件の高さ（画面での px）。これより長い時は、測って空ける */
const FOOT = 96;
/** 枠の上の見出しの高さ（画面での px） */
const HEAD = 28;
/** 上と下の道具に隠れない所（画面での px） */
const [TOP, BOTTOM] = [96, 72];
/** 図を全部見せる時の倍率。小さい方は、何の画面かが分かる所で止める */
const [LEAST, MOST] = [0.075, 0.6];
/** 1列のまま見せる倍率。これより小さくなるなら折り返す */
const ENOUGH = 0.15;
/** 要件の紙の幅（画面での px）。画面の枠より目立たせず、長い時だけ広げる */
const PAPER = [200, 280];
/** 広げた紙の、文章の幅（画面での px）。style.css の .sheet .prose と同じ */
const READ = 720;
/** 続けて描く時間（ms） */
const BREATH = 12;
const SVG = "http://www.w3.org/2000/svg";

export class Overview implements Stage {
  readonly root = el("div", { className: "overview", tabIndex: -1 });
  /** 図の倍率。要素を指している間も押せるよう、図とは別に置く */
  readonly corner = el("div");
  readonly #world = el("div", { className: "world" });
  readonly #lines = document.createElementNS(SVG, "svg");
  readonly #rings = document.createElementNS(SVG, "svg");
  readonly #camera: Camera;
  readonly #act: Actions;
  #cards: Card[] = [];
  readonly #title = el("h2", { className: "title" });
  #now: string | null = null;
  /** 要件の紙。全部見せた時に読める大きさにする */
  readonly #spec = el("section", { className: "spec" });
  /** 紙の大きさ（画面での px）と、縮める割合。無ければ、この機能に要件が無い */
  #paper?: { w: number; h: number; scale: number };
  #filling = 0;

  constructor(act: Actions) {
    this.#act = act;
    this.#world.append(this.#title);
    this.#lines.classList.add("lines");
    this.#rings.classList.add("lines");
    this.root.append(this.#lines, this.#world, this.#rings);
    this.#camera = new Camera(this.root, () => this.#moved());
    this.#tools();
    this.root.addEventListener("scroll", () => this.root.scrollTo(0, 0));
    this.root.addEventListener(
      "click",
      (e) => {
        if (this.#camera.dragged && e.detail) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true,
    );
    this.root.addEventListener("focusin", (e) => {
      const card = this.#cards.find(
        ({ root }) => e.target instanceof Node && root.contains(e.target),
      );
      if (
        card &&
        e.target instanceof Element &&
        e.target.matches(":focus-visible")
      )
        void this.#camera.glide(this.#centered(card));
    });
  }
  #tools() {
    render(
      html`<ui-toolbar class="corner bottom float" aria-label="Zoom">
        ${inBar(tool("less", "Zoom out", () => this.zoom(1 / 1.25), { key: "−" }))}${inBar(tool("more", "Zoom in", () => this.zoom(1.25), { key: "+" }))}</ui-toolbar
      >`,
      this.corner,
    );
  }
  /** 欄と並べる広さがあるか。無ければ縦に積む */
  get #wide() {
    return this.root.clientWidth > 760;
  }
  /** 紙が縦に収まる幅を選ぶ。それでも長ければ、読める所まで縮めて下へはみ出す */
  #measure() {
    if (!this.#spec.isConnected) {
      this.#paper = undefined;
      return;
    }
    const tall = this.root.clientHeight - TOP - BOTTOM;
    const widths = this.#wide ? PAPER : [this.root.clientWidth - 72];
    for (const w of widths) {
      this.#spec.style.width = `${w}px`;
      const h = this.#spec.offsetHeight;
      const scale = this.#wide ? Math.min(1, Math.max(0.8, tall / h)) : 1;
      this.#paper = { w: w * scale, h: h * scale, scale };
      if (h <= tall) return;
    }
  }
  /** 紙を画面の上に積んだ時の、紙の分の高さ */
  #top = 0;
  /** 図の倍率が z の時に紙を縮める割合。画面が主役なので、枠の幅の7割と、枠の高さに収める。長い時も、読める所で止める */
  #shrink(z: number) {
    if (!this.#paper || !this.#wide || !this.#cards.length) return 1;
    const sizes = this.#cards.map(({ size }) => size);
    const side = Math.max(...sizes.flatMap(({ w, h }) => [w, h])) * z * 0.7;
    const tall = Math.max(...sizes.map(({ h }) => h)) * z;
    return Math.min(
      1,
      Math.max(0.7, Math.min(side / this.#paper.w, tall / this.#paper.h)),
    );
  }
  draw({ title, tiles, now, pages }: Board) {
    if (pages.length) {
      render(
        papers(pages, (page, node) => void this.#spread(page, node)),
        this.#spec,
      );
      this.#world.append(this.#spec);
    } else this.#spec.remove();
    this.#title.textContent = tiles.length ? title : "";
    this.#now = now;
    // iframe は動かすと中身が消えるので、残る枠は置いたままにする
    const old = new Map(this.#cards.map((card) => [card.id, card]));
    this.#cards = tiles.map((tile) => {
      const kept = old.get(tile.id);
      const card = Object.assign(
        kept ?? { root: el("section"), x: 0, y: 0 },
        { source: [] },
        tile,
      );
      old.delete(tile.id);
      this.#dress(card);
      if (!kept) this.#world.append(card.root);
      return card;
    });
    for (const { root } of old.values()) root.remove();
    this.#place();
    this.#moved();
    void this.#fill();
  }
  /** 枠の中身を、今の画面から順に、止まらないよう少しずつ出す */
  async #fill() {
    const turn = ++this.#filling;
    const live = this.#act.live();
    let until = performance.now() + BREATH;
    for (const card of [...this.#cards].sort(
      (a, b) => Number(b.id === this.#now) - Number(a.id === this.#now),
    )) {
      const { frame, root } = card;
      const stage = root.querySelector<HTMLElement>(".stage");
      const shown = `${frame?.made} ${card.size.w}`;
      if (!frame || !stage || card.shown === shown) continue;
      stage.replaceChildren();
      // 今の画面は、今のスクロールの位置から引く
      show(stage, {
        ...frame,
        size: card.size,
        ...(card.id === this.#now &&
          frame.page === live.page && { scroll: live.scroll }),
      });
      card.shown = shown;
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
    for (const [i, card] of this.#cards.entries()) {
      const from = this.#cards[i - 1];
      const doc = from
        ? from.root.querySelector("iframe")?.contentDocument
        : null;
      card.source =
        from && doc
          ? card.pressed
              .flatMap((at) => find(at, doc)?.getBoundingClientRect() ?? [])
              .filter((at) => at.width && at.bottom > 0 && at.top < from.size.h)
          : [];
    }
    this.#moved();
  }

  has(id: string) {
    return this.#cards.some((x) => x.id === id);
  }
  zoom(by: number) {
    this.#camera.zoom(by);
  }
  /** その状態が本物の画面と重なる位置 */
  over(id: string | null) {
    const card = this.#cards.find((x) => x.id === id);
    if (!card) return;
    const { x, y, width } = this.#act.place();
    const z = width / card.size.w;
    return { x: x - card.x * z, y: y - card.y * z, z };
  }
  /** 触っていた画面から引き始める。無ければ、同じページの画面から */
  start(id: string | null) {
    const { page } = this.#act.live();
    const pose = this.over(
      id ?? this.#cards.find(({ frame }) => frame?.page === page)?.id ?? null,
    );
    if (pose) this.#camera.set(pose);
    return Boolean(pose);
  }
  async into(id: string) {
    const pose = this.over(id);
    if (pose) await this.#camera.glide(pose);
  }
  /** 紙を広げる前の、図の位置 */
  #before?: ReturnType<Overview["over"]>;
  /** 紙が読む大きさになるまで近づいてから、中身を出す */
  async #spread(page: Paper, node: Element) {
    const { pose } = this.#camera;
    const box = node.getBoundingClientRect();
    const { left, width } = this.#room();
    const w = Math.min(READ, width - 48);
    const by = w / box.width;
    this.#before = pose;
    // 途中で図を動かされても、中身は出す
    await Promise.race([
      this.#camera.glide({
        x: left + (width - w) / 2 - (box.x - pose.x) * by,
        y: TOP - (box.y - pose.y) * by,
        z: pose.z * by,
      }),
      sleep(500),
    ]);
    this.#act.read(page);
  }
  /** 広げた紙を閉じたら、元の位置に戻す */
  fold() {
    if (this.#before) void this.#camera.glide(this.#before);
    this.#before = undefined;
  }
  whole(now = false) {
    this.#before = undefined;
    this.#place();
    if (!this.#cards.length && !this.#paper) return;
    const { w } = this.#camera.size;
    const h = this.#camera.size.h - this.#top;
    const { clientHeight } = this.root;
    const { left, width } = this.#room();
    const z = this.#cards.length
      ? Math.max(LEAST, Math.min(MOST, this.#fit(w, h, width)))
      : 1;
    // 入り切らない時は、今の画面が見える所を出す
    const live = this.#cards.find(({ id }) => id === this.#now);
    const [free, tall] = [
      clientHeight - h * z,
      live ? clientHeight / 2 - (live.y + live.size.h / 2) * z : 0,
    ];
    const pose = {
      x: Math.max(left + 24, left + (width - w * z) / 2),
      y:
        free > TOP + BOTTOM
          ? Math.max(TOP, (free + TOP - BOTTOM) / 2)
          : Math.min(TOP, Math.max(clientHeight - BOTTOM - h * z, tall)),
      z,
    };
    if (this.#paper && !this.#wide) Object.assign(pose, { x: 36, y: TOP });
    if (now) this.#camera.set(pose);
    else void this.#camera.glide(pose);
  }
  #room() {
    const { left, right } = this.#act.inset();
    return { left, width: this.root.clientWidth - left - right };
  }
  /** 欄の出し入れで並びが変わらないよう、並べ方は左の欄がある時の幅で決める */
  #fit(
    w: number,
    h: number,
    width = this.root.clientWidth - (this.root.clientWidth > 760 ? 316 : 0),
  ) {
    return Math.min(
      (width - 72) / w,
      (this.root.clientHeight - TOP - BOTTOM) / h,
    );
  }
  #centered({ size, x, y }: Card) {
    const { left, width } = this.#room();
    const z = Math.min(
      (width * 0.8) / size.w,
      (this.root.clientHeight * 0.72) / size.h,
    );
    return {
      x: left + width / 2 - (x + size.w / 2) * z,
      y: this.root.clientHeight / 2 - (y + size.h / 2) * z,
      z,
    };
  }

  #foot = 0;
  /** 1列に並べ、小さくなり過ぎる時だけ、いちばん大きく見える所で折り返す */
  #best() {
    let best = { z: 0, columns: 1 };
    for (let columns = this.#cards.length; columns > 0; columns--) {
      // 見出しと線は画面での大きさが変わらないので、間は倍率から決める
      let z = 0.2;
      for (let i = 0; i < 6; i++) {
        const { w, h } = this.#arrange(columns, z);
        // 全部入らない時は、横だけ入れて縦に動かして見る
        z = Math.min(
          MOST,
          Math.max(this.#fit(w, h), Math.min(LEAST, this.#fit(w, 0))),
        );
      }
      if (z > best.z) best = { z, columns };
      if (best.z >= ENOUGH) break;
    }
    return { ...best, z: best.z || 1 };
  }
  #place() {
    this.#measure();
    this.#foot = this.#cards.some(({ needs }) => needs.length) ? FOOT : 0;
    let best = this.#best();
    const long = Math.max(
      0,
      ...this.#cards.map(({ root, size }) => {
        const needs = root.querySelector<HTMLElement>(".needs");
        if (!needs) return 0;
        needs.style.width = `${size.w * best.z}px`;
        const { offsetHeight } = needs;
        needs.style.width = "";
        return offsetHeight + 24;
      }),
    );
    if (long > this.#foot) {
      this.#foot = long;
      best = this.#best();
    }
    const { z } = best;
    const { w, h, top } = this.#arrange(best.columns, z);
    this.#top = top;
    this.#camera.size = { w, h: h + top };
    this.#spec.style.scale = String(
      ((this.#paper?.scale ?? 1) * this.#shrink(z)) / z,
    );
    const [first] = this.#cards;
    this.#title.style.translate = `${first?.x ?? 0}px ${first?.y ?? 0}px`;
    for (const { root, x, y } of this.#cards)
      root.style.translate = `${x}px ${y}px`;
  }
  #arrange(columns: number, z: number) {
    const cell = {
      w: Math.max(1, ...this.#cards.map(({ size }) => size.w)),
      h: Math.max(1, ...this.#cards.map(({ size }) => size.h)),
    };
    const foot = this.#foot;
    const [stepX, stepY] = [cell.w + GAP.x / z, cell.h + (GAP.y + foot) / z];
    // 紙は画面での大きさで決めるので、図の中の大きさは倍率で割る
    const k = this.#shrink(z);
    const [w, h] = [(this.#paper?.w ?? 0) * k, (this.#paper?.h ?? 0) * k];
    const left = w && this.#wide ? (w + GAP.x) / z : 0;
    const top = h && !this.#wide ? (h + GAP.y + HEAD) / z : 0;
    for (const [i, card] of this.#cards.entries())
      Object.assign(card, {
        x: left + (i % columns) * stepX,
        y: top + Math.floor(i / columns) * stepY,
      });
    const rows = Math.ceil(this.#cards.length / columns);
    const tall = this.root.clientHeight - TOP - BOTTOM;
    return {
      w: left + (Math.min(columns, this.#cards.length) - 1) * stepX + cell.w,
      // 縦に積む時は、下へ動かして見る
      h: Math.max(
        (rows - 1) * stepY + cell.h + foot / z,
        this.#wide ? Math.min(h, tall) / z : 0,
      ),
      // 狭い窓で、画面の上に積んだ紙の高さ
      top,
    };
  }

  /** 枠の見出しと道具を、今の中身に合わせる */
  #dress(card: Card) {
    const { root, id, size, frame, label, todo, wrong, needs } = card;
    const act = this.#act;
    root.className = [
      "card",
      id === this.#now ? "now" : "",
      wrong ? "wrong" : "",
      frame ? "" : "bare",
    ]
      .filter(Boolean)
      .join(" ");
    root.style.setProperty("--w", `${size.w}px`);
    root.style.setProperty("--h", `${size.h}px`);
    root.dataset.id = id;
    const stage =
      root.querySelector(".stage") ?? el("div", { className: "stage" });
    if (!stage.parentNode) root.append(stage);
    for (const node of [...root.children]) if (node !== stage) node.remove();
    root.prepend(el("header", { title: label }, label));
    if (!frame) root.append(el("p", { className: "blank" }, todo ? label : ""));
    root.append(
      button({ className: "face", ariaLabel: `Open ${label}` }, () => {
        if (frame) act.open(frame);
        else act.bare();
      }),
    );
    if (needs.length) {
      const list = el("ul", { className: "needs" });
      render(
        needs.map(
          ({ name, text, at }) =>
            html`<li
              class="prose"
              @pointerenter=${() =>
                act.mark(at ? [{ page: "", at, label: text, state: id }] : [])}
              @pointerleave=${() => act.mark([])}
            >
              ${name ? html`<h3>${name}</h3>` : nothing}${prose(text)}
            </li>`,
        ),
        list,
      );
      root.append(list);
    }
    if (wrong) root.append(el("p", { className: "why tag" }, wrong));
  }

  #moved() {
    const { x, y, z } = this.#camera.pose;
    this.#world.style.transform = `translate(${x}px, ${y}px) scale(${z})`;
    this.#world.style.setProperty("--z", String(z));
    this.#lines.replaceChildren(
      ...this.#cards.flatMap((card, i) => this.#line(card, this.#cards[i - 1])),
    );
    this.#rings.replaceChildren(
      ...this.#cards.flatMap((card, i) => this.#ring(card, this.#cards[i - 1])),
    );
  }
  /** 押した所の高さから次の画面へ、角を丸めた線を引く */
  #line({ size, todo, x, y, source }: Card, from?: Card): SVGElement[] {
    if (!from) return [];
    const { pose } = this.#camera;
    const at = (px: number, py: number): Point => [
      px * pose.z + pose.x,
      py * pose.z + pose.y,
    ];
    const [bx, by] = at(x, y + size.h / 2);
    const last = source.at(-1);
    const [ax, ay] = at(
      from.x + from.size.w,
      from.y +
        (last
          ? Math.min(from.size.h, Math.max(0, (last.top + last.bottom) / 2))
          : from.size.h / 2),
    );
    const lane = bx - 24;
    const end: Point[] = [
      [lane, by],
      [bx - 7, by],
    ];
    // 折り返す時は、段の間を通って左へ戻る
    const between = at(0, y)[1] - GAP.y + 10;
    const way: Point[] =
      lane > ax
        ? [[ax, ay], [lane, ay], ...end]
        : [
            [ax, ay],
            [ax + 16, ay],
            [ax + 16, between],
            [lane, between],
            ...end,
          ];
    return [
      draw("path", { class: `line${todo ? " dashed" : ""}`, d: rounded(way) }),
      draw("path", { class: "tip", d: `M${bx - 1},${by} l-8,-4.5 v9 z` }),
    ];
  }
  /** 押した所の囲み */
  #ring({ source }: Card, from?: Card): SVGElement[] {
    if (!from) return [];
    return source.map((box) => {
      const { x, y, width, height } = this.#onScreen(from, box);
      return draw("rect", {
        class: "ring",
        x: x - 3,
        y: y - 3,
        width: width + 6,
        height: height + 6,
        rx: 5,
      });
    });
  }

  // ---- 指す
  /** 枠の中なら要素、枠の上の見出しなら画面そのもの */
  pick(x: number, y: number): Hit | null {
    const { pose } = this.#camera;
    const at = (card: Card, above = 0) => {
      const { left, top, right, bottom } = this.#onScreen(
        card,
        new DOMRect(0, 0, card.size.w, card.size.h),
      );
      return x >= left && x <= right && y >= top - above && y <= bottom;
    };
    const said = this.#sentences().findLast((node) =>
      covers(node.getBoundingClientRect(), x, y),
    );
    if (said) return this.#quote(said);
    const card = this.#cards.findLast((each) => at(each));
    for (const each of card ? [] : this.#cards)
      for (const [i, node] of each.root
        .querySelectorAll(".needs li")
        .entries()) {
        const box = node.getBoundingClientRect();
        const need = each.needs[i];
        // 要件の文を押したら、その文が付いた要素へのコメントにする
        if (need?.at && covers(box, x, y))
          return {
            ...this.#screen(each),
            spot: {
              page: each.frame?.page ?? "",
              at: need.at,
              label: need.text,
            },
            box,
          };
      }
    const titled = card
      ? undefined
      : this.#cards.findLast((each) => at(each, HEAD));
    if (titled) return this.#screen(titled);
    if (!card) return null;
    const doc = card.root.querySelector("iframe")?.contentDocument;
    if (!doc) return this.#screen(card);
    const node = hitIn(
      doc,
      (x - pose.x) / pose.z - card.x,
      (y - pose.y) / pose.z - card.y,
    );
    return node && this.#hit(card, node);
  }
  /** 要件の紙の中の、コメントを付けられる文 */
  #sentences() {
    return this.#paper
      ? [
          ...this.#spec.querySelectorAll(
            ".prose > :not(ul, ol, table), .prose :is(li, tr)",
          ),
        ]
      : [];
  }
  #quote(node: Element): Hit {
    const text = textOf(node);
    return {
      spot: { page: "", at: [], label: text },
      state: null,
      html: "",
      text,
      look: {
        name: "Spec",
        size: "",
        margin: [0, 0, 0, 0],
        padding: [0, 0, 0, 0],
      },
      scale: this.#camera.pose.z,
      box: node.getBoundingClientRect(),
    };
  }
  #hit(card: Card, node: Element): Hit {
    return {
      ...spotOf(node, card.frame?.page ?? ""),
      state: card.id,
      scale: this.#camera.pose.z,
      box: this.#onScreen(
        card,
        clipped(node.getBoundingClientRect(), card.size),
      ),
    };
  }
  #screen(card: Card): Hit {
    const { id, label, size, frame } = card;
    return {
      spot: { page: frame?.page ?? "", at: [], label },
      state: id,
      html: "",
      text: "",
      look: {
        name: label,
        size: "",
        margin: [0, 0, 0, 0],
        padding: [0, 0, 0, 0],
      },
      scale: this.#camera.pose.z,
      box: this.#onScreen(card, new DOMRect(0, 0, size.w, size.h)),
    };
  }
  /** 丸ごと囲んだ枠は画面そのもの、一部なら中の要素 */
  sweep(area: DOMRect): Hit[] {
    const { pose } = this.#camera;
    const said = this.#sentences().filter((node) => {
      const box = node.getBoundingClientRect();
      return (
        covers(area, box.left, box.top) && covers(area, box.right, box.bottom)
      );
    });
    if (said.length) return said.map((node) => this.#quote(node));
    return this.#cards.flatMap((card) => {
      const doc = card.root.querySelector("iframe")?.contentDocument;
      const inner = clipped(
        new DOMRect(
          (area.x - pose.x) / pose.z - card.x,
          (area.y - pose.y) / pose.z - card.y,
          area.width / pose.z,
          area.height / pose.z,
        ),
        card.size,
      );
      if (inner.width <= 0 || inner.height <= 0) return [];
      if (inner.width >= card.size.w && inner.height >= card.size.h)
        return [this.#screen(card)];
      return doc ? within(doc, inner).map((node) => this.#hit(card, node)) : [];
    });
  }
  boxes(spot: Spot, state?: string | null) {
    const only = state ? this.#cards.filter(({ id }) => id === state) : [];
    if (!spot.at.length && !state)
      return this.#sentences()
        .filter((node) => textOf(node) === spot.label)
        .slice(0, 1)
        .map((node) => node.getBoundingClientRect());
    if (!spot.at.length)
      return only.map((card) =>
        this.#onScreen(card, new DOMRect(0, 0, card.size.w, card.size.h)),
      );
    return (only.length ? only : this.#cards).flatMap((card) => {
      const box = this.#has(card, spot)?.getBoundingClientRect();
      const { w, h } = card.size;
      if (
        !box ||
        box.bottom < 8 ||
        box.top > h - 8 ||
        box.right < 0 ||
        box.left > w
      )
        return only.length
          ? [this.#onScreen(card, new DOMRect(w - 40, 40))]
          : [];
      return [this.#onScreen(card, clipped(box, card.size))];
    });
  }
  #onScreen({ x, y }: Card, box: DOMRect) {
    const { pose } = this.#camera;
    return new DOMRect(
      (x + box.x) * pose.z + pose.x,
      (y + box.y) * pose.z + pose.y,
      box.width * pose.z,
      box.height * pose.z,
    );
  }
  #has({ frame, root }: Card, spot: Spot) {
    const doc =
      (!spot.page || frame?.page === spot.page) &&
      root.querySelector("iframe")?.contentDocument;
    const node = doc ? find(spot.at, doc) : null;
    return node?.getBoundingClientRect().width ? node : null;
  }
  /** その要素のある枠を真ん中に出す。枠の中も、要素が見える所まで動かす */
  bring(spot: Spot, state?: string | null) {
    const only = state && this.#cards.find(({ id }) => id === state);
    const cards = only
      ? [only]
      : this.#cards.filter((card) => this.#has(card, spot));
    for (const card of cards) {
      const node = this.#has(card, spot);
      const box = node?.getBoundingClientRect();
      if (
        box &&
        (box.top < 0 || (box.bottom > card.size.h && box.height < card.size.h))
      )
        node?.scrollIntoView({ block: "center", behavior: "instant" });
    }
    this.#aim();
    if (cards[0]) void this.#camera.glide(this.#centered(cards[0]));
  }
  /** 枠1つを大きく出す */
  one(id: string) {
    const card = this.#cards.find((x) => x.id === id);
    this.#before = undefined;
    if (card) void this.#camera.glide(this.#centered(card));
  }
  wheel(e: WheelEvent) {
    this.root.dispatchEvent(new WheelEvent("wheel", e));
  }
}

type Point = [x: number, y: number];
/** 折れ線の角を丸める */
const rounded = (points: Point[]) =>
  points
    .map(([x, y], i) => {
      const [before, after] = [points[i - 1], points[i + 1]];
      if (!before) return `M${x},${y}`;
      if (!after) return `L${x},${y}`;
      const toward = ([px, py]: Point) => {
        const far = Math.hypot(px - x, py - y) || 1;
        const r = Math.min(10, far / 2) / far;
        return `${x + (px - x) * r},${y + (py - y) * r}`;
      };
      return `L${toward(before)} Q${x},${y} ${toward(after)}`;
    })
    .join(" ");
const covers = ({ left, top, right, bottom }: DOMRect, x: number, y: number) =>
  x >= left && x <= right && y >= top && y <= bottom;
/** 枠からはみ出さない所だけ */
const clipped = (
  { left, top, right, bottom }: DOMRect,
  { w, h }: { w: number; h: number },
) => {
  const [x, y] = [Math.max(0, left), Math.max(0, top)];
  return new DOMRect(x, y, Math.min(w, right) - x, Math.min(h, bottom) - y);
};
const draw = (tag: string, attributes: Record<string, string | number>) => {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributes))
    node.setAttribute(k, String(v));
  return node;
};
