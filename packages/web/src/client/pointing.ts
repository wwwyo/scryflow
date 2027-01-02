// 要素を指して、コメントを書く。本物の画面と俯瞰のどちらでも、同じ口（Stage）で動く。
import "@ui-sdk/web/popover";
import "@ui-sdk/web/textarea";
import { html, nothing, render, type TemplateResult } from "lit";
import { el, type Look } from "./dom.ts";
import { marks } from "./store.ts";
import { button, tool } from "./ui.ts";
import { listen } from "./voice.ts";
import type { Change, Comment, Place, Spot } from "./types.ts";

export interface Hit {
  spot: Spot;
  state: string | null;
  html: string;
  text: string;
  look: Look;
  /** 画面での位置と、図の倍率 */ box: DOMRect;
  scale: number;
}
export interface Stage {
  pick(x: number, y: number): Hit | null;
  /** 囲んだ中の要素 */
  sweep(area: DOMRect): Hit[];
  /** その要素が見えている所。state があれば、その状態の枠だけ */
  boxes(spot: Spot, state?: string | null): DOMRect[];
}
interface Hooks {
  stage: () => Stage;
  comments: () => Comment[];
  /** その画面の名前と、書いたファイル */
  screen: (place?: Place) => Pick<Comment, "screen" | "file">;
  /** できなければ、その理由 */
  send: (change: Change) => Promise<string | null>;
  /** 指すのを始めた・やめた */
  turned: () => void;
  wheel: (e: WheelEvent) => void;
  /** 要素の無い所にも書けるか */
  blank: () => boolean;
}

/** これより短いドラッグは、押したとみなす */
const SLOP = 5;

export class Pointing {
  readonly root = el("div", { className: "pointing" });
  /** 指している間 */
  on = false;
  readonly #hooks: Hooks;
  readonly #rings = el("div");
  readonly #pins = el("div");
  readonly #layer = el("div", { className: "aim", hidden: true });
  readonly #aimed = el("div");
  readonly #name = el("div", { className: "name", hidden: true });
  readonly #area = el("div", { className: "area", hidden: true });
  #card?: {
    root: HTMLElement;
    paint: () => void;
    /** 書いた物を送る。送れなければ false */ leave?: () => Promise<boolean>;
  };
  /** 聞き取りをやめる */
  #hush?: () => void;
  /** 要件を満たす所。要件の文を指している間だけ塗る */
  lit: (Spot & { state: string | null })[] = [];
  /** コメントを付ける所 */
  #places: Place[] = [];

  constructor(hooks: Hooks) {
    this.#hooks = hooks;
    this.root.append(
      this.#rings,
      this.#layer,
      this.#aimed,
      this.#name,
      this.#area,
      this.#pins,
    );
    let from: DOMPoint | null = null;
    const swept = (e: PointerEvent) => {
      if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) < SLOP)
        return null;
      return new DOMRect(
        Math.min(from.x, e.clientX),
        Math.min(from.y, e.clientY),
        Math.abs(e.clientX - from.x),
        Math.abs(e.clientY - from.y),
      );
    };
    this.#layer.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      from = new DOMPoint(e.clientX, e.clientY);
      this.#layer.setPointerCapture(e.pointerId);
    });
    // ⇧ で足しても、書いている欄から焦点を外さない
    this.#layer.addEventListener("mousedown", (e) => e.preventDefault());
    this.#layer.addEventListener("pointermove", (e) => {
      const area = swept(e);
      this.#area.hidden = !area;
      if (area) place(this.#area, area);
      const hit = area ? null : hooks.stage().pick(e.clientX, e.clientY);
      this.#show(area ? hooks.stage().sweep(area) : hit ? [hit] : []);
    });
    this.#layer.addEventListener("pointercancel", () => {
      from = null;
      this.#area.hidden = true;
    });
    this.#layer.addEventListener("pointerup", async (e) => {
      const area = swept(e);
      const pressed = Boolean(from);
      from = null;
      this.#area.hidden = true;
      if (!pressed) return;
      const one = area ? null : hooks.stage().pick(e.clientX, e.clientY);
      const hits = area ? hooks.stage().sweep(area) : one ? [one] : [];
      if (!hits.length && !hooks.blank()) return;
      this.#show([]);
      const places = hits.map(({ spot, state, html }) => ({
        ...spot,
        state,
        html,
      }));
      if (e.shiftKey && this.#card) this.#add(places);
      // 書いたまま次の所を押したら、送ってから次へ移る
      else if ((await this.#card?.leave?.()) ?? true)
        this.#write(places, () => new DOMRect(e.clientX, e.clientY));
    });
    this.#layer.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        hooks.wheel(e);
      },
      { passive: false },
    );
    const tick = () => {
      this.#draw();
      requestAnimationFrame(tick);
    };
    tick();
  }

  /** 指している要素を、開発者ツールと同じ色で塗る。青は中身、緑は内側の余白、橙は外側の余白 */
  #show(hits: Hit[]) {
    fill(
      this.#aimed,
      hits,
      () =>
        el(
          "div",
          { className: "margin" },
          el(
            "div",
            { className: "padding" },
            el("div", { className: "content" }),
          ),
        ),
      (node, { box, scale, look }) => {
        const wide = (sides: readonly number[]) =>
          sides.map((x) => `${x * scale}px`).join(" ");
        const [top, right, bottom, left] = look.margin.map(
          (x) => x * scale,
        ) as [number, number, number, number];
        place(
          node,
          new DOMRect(
            box.x - left,
            box.y - top,
            box.width + left + right,
            box.height + top + bottom,
          ),
        );
        node.style.borderWidth = wide(look.margin);
        const padding = node.firstElementChild;
        if (padding instanceof HTMLElement)
          padding.style.borderWidth = wide(look.padding);
      },
    );
    const [hit, ...more] = hits;
    this.#name.hidden = !hit;
    if (!hit) return;
    this.#name.replaceChildren(
      ...(more.length
        ? [el("b", {}, `${hits.length} elements`)]
        : [el("b", {}, hit.look.name), el("span", {}, hit.look.size)]),
    );
    const top = Math.min(...hits.map(({ box }) => box.top));
    const under = top < 44;
    this.#name.classList.toggle("under", under);
    this.#name.style.translate = `${Math.max(6, Math.min(innerWidth - this.#name.offsetWidth - 6, Math.min(...hits.map(({ box }) => box.left))))}px ${under ? Math.max(...hits.map(({ box }) => box.bottom)) + 8 : top - this.#name.offsetHeight - 8}px`;
  }

  /** 吹き出しを開いている */
  get busy() {
    return Boolean(this.#card);
  }
  turn(on: boolean) {
    this.on = on;
    this.#layer.hidden = !on;
    this.#show([]);
    this.close();
    this.#hooks.turned();
  }
  /** 開いている物を1つ閉じる。何も無ければ false */
  back() {
    if (this.#card) {
      this.close();
      return true;
    }
    if (this.on) {
      this.turn(false);
      return true;
    }
    return false;
  }
  close() {
    this.#hush?.();
    this.#hush = undefined;
    this.#card?.root.remove();
    this.#card = undefined;
    this.#places = [];
  }

  #draw() {
    const stage = this.#hooks.stage();
    fill(
      this.#rings,
      [...this.#places, ...this.lit].flatMap((x) => stage.boxes(x, x.state)),
      () => el("div", { className: "box" }),
      place,
    );
    const pins = this.#hooks.comments().flatMap((note, i) => {
      const [first] = note.places;
      const [box] = first ? stage.boxes(first, first.state) : [];
      return box ? [{ note, box, no: i + 1 }] : [];
    });
    fill(
      this.#pins,
      pins,
      () => el("span"),
      (seat, { note, box, no }) => {
        const pin = seat.querySelector("button") ?? this.#pin(seat);
        this.#pinned.set(pin, () => this.read(note, box));
        pin.style.translate = `${Math.min(innerWidth - 24, box.right - 10)}px ${Math.max(2, box.top - 10)}px`;
        if (pin.textContent !== String(no)) pin.textContent = String(no);
        pin.classList.toggle("done", note.resolved);
        pin.ariaLabel = `Comment ${no}: ${note.body}`;
      },
    );
  }
  /** 番号の印。どのコメントを開くかは、描くたびに替わる */
  readonly #pinned = new WeakMap<HTMLButtonElement, () => void>();
  #pin(seat: HTMLElement) {
    const outer = button({ className: "pin" }, () => {
      if (pin) this.#pinned.get(pin)?.();
    });
    const pin = outer.querySelector("button");
    if (!pin) throw new Error("no pin");
    seat.append(outer);
    return pin;
  }
  /** at の横に、吹き出しを開く */
  #open(
    at: () => DOMRect | undefined,
    name: string,
    save: () => void,
    inside: () => TemplateResult,
    leave?: () => Promise<boolean>,
  ) {
    this.close();
    const root = el("div");
    const keyed = (e: KeyboardEvent) => {
      if (
        e.key === "Enter" &&
        !e.shiftKey &&
        !e.isComposing &&
        e.target instanceof HTMLTextAreaElement
      ) {
        e.preventDefault();
        save();
      }
    };
    const paint = () =>
      render(
        html`<ui-popover dismissible="false" modal="false"
          ><ui-popover-content
            class="note-card float"
            aria-label=${name}
            side=${innerWidth > 760 ? "right" : "bottom"}
            align="start"
            side-offset="14"
            collision-padding="10"
            initial-focus="textarea"
            final-focus="none"
          >
            <form
              @submit=${(e: Event) => {
                e.preventDefault();
                save();
              }}
              @keydown=${keyed}
            >
              ${inside()}
            </form></ui-popover-content
          ></ui-popover
        >`,
        root,
      );
    this.#card = { root, paint, ...(leave && { leave }) };
    this.root.append(root);
    paint();
    let last = new DOMRect(innerWidth / 2, innerHeight / 3);
    void root.querySelector("ui-popover")?.api.open({
      anchor: { getBoundingClientRect: () => (last = at() ?? last) },
    });
    const area = root.querySelector("textarea");
    if (!area) throw new Error("no textarea");
    return area;
  }
  /** 左の欄の、要件の文かテストケースへのコメント。state はテストケースの画面 */
  about(label: string, node: Element, state: string | null = null) {
    this.#write([{ page: "", at: [], label, state, html: "" }], () =>
      node.getBoundingClientRect(),
    );
  }
  #write(places: Place[], at: () => DOMRect) {
    let [on, why] = [false, ""];
    const turn = (to: boolean) => {
      this.#hush?.();
      this.#hush = to
        ? listen?.(area, (said) => {
            marks.set("voice", false);
            turn(false);
            why = said;
            this.#card?.paint();
          })
        : undefined;
      [on, why] = [to, ""];
      this.#card?.paint();
    };
    const leave = async () => {
      const text = area.value.trim();
      if (!text) return true;
      why =
        (await this.#hooks.send({
          kind: "put",
          comment: {
            id: crypto.randomUUID(),
            createdAt: new Date().toISOString(),
            body: text,
            places: this.#places,
            ...this.#hooks.screen(this.#places[0]),
            look: {
              size: marks.get("size") ?? undefined,
              theme: marks.get("theme") ?? undefined,
            },
            env: { url: location.origin },
          },
        })) ?? "";
      if (why) {
        this.#card?.paint();
        return false;
      }
      this.close();
      return true;
    };
    // 打ち始めたら、聞いた言葉が混ざらないように止める
    const typed = () => {
      if (on) turn(false);
    };
    const area = this.#open(
      at,
      "New comment",
      () => void leave(),
      () =>
        html` <small>${names(this.#places)}</small>
          <ui-textarea auto-resize>
            <textarea
              aria-label="Comment"
              placeholder=${on ? "Listening…" : "What should it do?"}
              @input=${typed}
              @compositionstart=${typed}
            ></textarea>
          </ui-textarea>
          ${why ? html`<p class="why">${why}</p>` : nothing}
          <div class="ends">
            ${
              listen
                ? html`<span
                    class="talk"
                    @mousedown=${(e: Event) => e.preventDefault()}
                    >${tool(
                      "talk",
                      on ? "Stop" : "Talk",
                      () => {
                        marks.set("voice", !on);
                        turn(!on);
                      },
                      { pressed: on },
                    )}</span
                  >`
                : nothing
            }<ui-button
              ><button type="submit" class="strong">Comment</button></ui-button
            >
          </div>`,
      leave,
    );
    this.#add(places);
    turn(Boolean(listen) && (marks.get("voice") ?? true));
  }
  /** 同じコメントに付ける所を足す。もう一度選んだ所は外す */
  #add(places: Place[]) {
    const key = ({ state, at }: Place) => `${state} ${at.join()}`;
    const [old, next] = [
      new Set(this.#places.map(key)),
      new Set(places.map(key)),
    ];
    const left = [
      ...this.#places.filter((x) => !next.has(key(x))),
      ...places.filter((x) => !old.has(key(x))),
    ];
    if (left.length) this.#places = left;
    this.#card?.paint();
  }
  /** 付けた所が今の画面に無ければ、beside の横に出す */
  read(note: Comment, beside: DOMRect) {
    const send = async (change: Change) => {
      if ((await this.#hooks.send(change)) === null) this.close();
    };
    const [first] = note.places;
    const area = this.#open(
      () =>
        (first && this.#hooks.stage().boxes(first, first.state)[0]) ?? beside,
      "Comment",
      () => {
        const reply = area.value.trim();
        if (reply)
          void send({
            kind: "reply",
            id: note.id,
            reply: {
              id: crypto.randomUUID(),
              by: "person",
              body: reply,
              createdAt: new Date().toISOString(),
            },
          });
      },
      () =>
        html` <small>${names(note.places)}</small>
          <p>${note.body}</p>
          ${note.replies.map(({ by, body }) => html`<p><small>${by === "agent" ? "Agent" : "You"}</small>${body}</p>`)}
          <ui-textarea auto-resize>
            <textarea
              aria-label="Reply"
              placeholder="Reply"
              rows="1"
            ></textarea>
          </ui-textarea>
          <div class="ends">
            <ui-button @action=${() => void send({ kind: "gone", id: note.id })}
              ><button type="button">Delete</button></ui-button
            ><ui-button
              @action=${() => void send({ kind: "resolve", id: note.id, resolved: !note.resolved })}
              ><button type="button">
                ${note.resolved ? "Reopen" : "Resolve"}
              </button></ui-button
            >
          </div>`,
    );
    this.#places = note.places;
  }
}

const names = (places: Place[]) =>
  places.length > 1
    ? `${places.length} elements: ${places.map(({ label }) => label).join(", ")}`
    : (places[0]?.label ?? "");
const place = (node: HTMLElement, { x, y, width, height }: DOMRect) => {
  node.style.translate = `${x}px ${y}px`;
  node.style.width = `${width}px`;
  node.style.height = `${height}px`;
};
/** 要る数だけ要素をそろえて、1つずつ直す */
function fill<T>(
  root: HTMLElement,
  items: T[],
  make: () => HTMLElement,
  set: (node: HTMLElement, item: T) => void,
) {
  while (root.childElementCount > items.length) root.lastElementChild?.remove();
  while (root.childElementCount < items.length) root.append(make());
  items.forEach((item, i) => {
    const node = root.children[i];
    if (node instanceof HTMLElement) set(node, item);
  });
}
