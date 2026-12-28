import type { Path, Spot, Step } from "./types.ts";

/** shadow root を持てるように、名前に - が要る */
export const TAG = "scryflow-tool";

export const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
};
export const sleep = (ms: number) =>
  new Promise((done) => setTimeout(done, ms));

export function pathOf(target: Element): Path {
  // snapshot の iframe の要素も来るので、instanceof では見分けられない
  const root = target.getRootNode() as Document | ShadowRoot;
  const parts: string[] = [];
  for (let node: Element | null = target; node; node = node.parentElement) {
    const id = node.id && `#${CSS.escape(node.id)}`;
    if (id && root.querySelectorAll(id).length === 1) {
      parts.unshift(id);
      break;
    }
    // html の子には scryflow 自身も入るので、順番では数えない
    if (node.parentElement === target.ownerDocument.documentElement) {
      parts.unshift(node.localName);
      break;
    }
    parts.unshift(
      node.parentElement
        ? `:nth-child(${[...node.parentElement.children].indexOf(node) + 1})`
        : node.localName,
    );
  }
  const here = parts.join(" > ");
  return "host" in root ? [...pathOf(root.host), here] : [here];
}

export function find(path: Path, doc: Document = document): Element | null {
  let root: Document | ShadowRoot | null | undefined = doc;
  let found: Element | null = null;
  for (const part of path) {
    found = root?.querySelector(part) ?? null;
    root = found?.shadowRoot;
  }
  return found;
}

const CONTROLS =
  "a, button, summary, label, [role=button], [role=tab], [role=menuitem], input, select, textarea";
/** 押すと何かが起きるはずの要素 */
export const controlOf = (target: Element) =>
  target.closest<HTMLElement>(CONTROLS);

/** 押した物の名前。見えている字を優先する */
export function labelOf(target: Element) {
  const named = controlOf(target) ?? target;
  const field = named as Partial<HTMLInputElement>;
  // label の無い checkbox は、並んでいる字で呼ぶ
  const shown =
    field.labels?.[0] ??
    (field.type === "checkbox" || field.type === "radio"
      ? named.parentElement
      : null) ??
    named;
  const text = (shown as Partial<HTMLElement>).innerText ?? shown.textContent;
  const label =
    text?.trim().split("\n")[0] ||
    named.getAttribute("aria-label") ||
    named.getAttribute("title") ||
    named.getAttribute("placeholder") ||
    named.localName;
  return label.length > 28 ? `${label.slice(0, 27)}…` : label;
}

/** 数だけの違いと、長くて切った終わりは、同じ名前とみなす */
const alike = (a: string, b: string) => {
  const [x, y] = [a, b].map((text) =>
    text.replace(/\d+/g, "0").replace(/…$/, ""),
  ) as [string, string];
  return (
    x === y ||
    (x.length > 9 && y.length > 9 && (x.startsWith(y) || y.startsWith(x)))
  );
};
/** 画面の外なら、見える所まで動かす */
export const reveal = (node: Element | null | undefined) => {
  const box = node?.getBoundingClientRect();
  if (
    box &&
    (box.top < 0 ||
      box.top > innerHeight - 40 ||
      (box.bottom > innerHeight && box.height < innerHeight))
  )
    node?.scrollIntoView({ block: "center", behavior: "instant" });
};
/** 操作する要素。並びが変わって別の要素になっていたら、同じ名前の物を探す */
export function seek({ at, label }: Step): Element | null {
  // 押す要素を決めていないキーは、焦点のある所へ送る
  if (!at.length) return document.activeElement ?? document.body;
  const node = find(at);
  if (
    node &&
    (alike(labelOf(node), label) || /^#[^ >]+$/.test(at.at(-1) ?? ""))
  )
    return node;
  const named = [...roots(document)]
    .flatMap((root) => [...root.querySelectorAll(CONTROLS)])
    .filter((x) => x.checkVisibility() && alike(labelOf(x), label));
  return named.length === 1 ? (named[0] ?? null) : null;
}

/** 画面の document と全部の shadow root。scryflow 自身は除く */
export function* roots(
  root: Document | ShadowRoot,
): Generator<Document | ShadowRoot> {
  yield root;
  for (const node of root.querySelectorAll("*"))
    if (node.shadowRoot && node.localName !== TAG)
      yield* roots(node.shadowRoot);
}

/** その点の、いちばん内側の要素 */
export function hitIn(doc: Document, x: number, y: number): Element | null {
  let hit =
    doc.elementsFromPoint(x, y).find(({ localName }) => localName !== TAG) ??
    null;
  for (
    let inner = hit?.shadowRoot?.elementFromPoint(x, y);
    hit && inner && inner !== hit;
    inner = hit.shadowRoot?.elementFromPoint(x, y)
  )
    hit = inner;
  return hit;
}
export const words = (text: string) => text.replace(/\s+/g, " ").trim();
export const textOf = (node: Element) =>
  words((node as Partial<HTMLElement>).innerText ?? node.textContent ?? "");
type Sides = readonly [
  top: number,
  right: number,
  bottom: number,
  left: number,
];
/** 指した要素の見せ方に要る物 */
export interface Look {
  name: string;
  size: string;
  margin: Sides;
  padding: Sides;
}
export function lookOf(node: Element): Look {
  const style = node.ownerDocument.defaultView?.getComputedStyle(node);
  const { width, height } = node.getBoundingClientRect();
  const sides = (name: "margin" | "padding", more = "") =>
    (["Top", "Right", "Bottom", "Left"] as const).map(
      (side) =>
        Math.max(0, Number.parseFloat(style?.[`${name}${side}`] ?? "") || 0) +
        ((more && Number.parseFloat(style?.[`border${side}Width`] ?? "")) || 0),
    ) as unknown as Sides;
  const kind = [...node.classList]
    .slice(0, 2)
    .map((x) => `.${x}`)
    .join("");
  return {
    name: `${node.localName}${node.id ? `#${node.id}` : kind}`,
    size: `${Math.round(width)} × ${Math.round(height)}`,
    margin: sides("margin"),
    padding: sides("padding", "border"),
  };
}
export const spotOf = (
  node: Element,
  page: string,
): { spot: Spot; html: string; text: string; look: Look } => ({
  spot: { page, at: pathOf(node), label: labelOf(node) },
  html: node.outerHTML.slice(0, 300),
  text: textOf(node),
  look: lookOf(node),
});

/** 囲んだ中に丸ごと入る要素。入れ子なら外側だけ */
export function within(doc: Document, area: DOMRect): Element[] {
  const found: Element[] = [];
  const walk = (node: Element) => {
    if (
      node.localName === TAG ||
      ["script", "style", "template"].includes(node.localName) ||
      !node.checkVisibility()
    )
      return;
    const box = node.getBoundingClientRect();
    if (
      box.width &&
      box.height &&
      box.left >= area.left &&
      box.right <= area.right &&
      box.top >= area.top &&
      box.bottom <= area.bottom
    ) {
      found.push(node);
      return;
    }
    for (const child of (node.shadowRoot ?? node).children) walk(child);
  };
  if (doc.body) for (const child of doc.body.children) walk(child);
  return found;
}

/** 開き直す。ブラウザが入力欄を元の字で埋め直さないよう、先に空へ戻す */
export function reopen() {
  for (const root of roots(document)) {
    for (const field of root.querySelectorAll<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >("input, textarea, select")) {
      if (field instanceof HTMLSelectElement)
        for (const option of field.options)
          option.selected = option.defaultSelected;
      else if (field.type !== "file") field.value = field.defaultValue;
      if (field instanceof HTMLInputElement)
        field.checked = field.defaultChecked;
    }
  }
  location.reload();
}

/** いちばん手前に置く。アプリの modal が開くと、その外は押せなくなるので中へ移る */
export function front(host: HTMLElement) {
  const home =
    [...document.querySelectorAll("dialog:modal")].at(-1) ??
    document.documentElement;
  if (host.parentNode === home) return;
  home.append(host);
  host.popover = "manual";
  host.showPopover();
}
