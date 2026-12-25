import type { Path, Spot } from "./types.ts";

export const TAG = "debug-mode";

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
};
export const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

export function pathOf(target: Element): Path {
  // snapshot の iframe の要素も来るので、instanceof では見分けられない
  const root = target.getRootNode() as Document | ShadowRoot;
  const parts: string[] = [];
  for (let node: Element | null = target; node; node = node.parentElement) {
    const id = node.id && `#${CSS.escape(node.id)}`;
    if (id && root.querySelectorAll(id).length === 1) { parts.unshift(id); break; }
    // html の子には debug mode 自身も入るので、順番では数えない
    if (node.parentElement === target.ownerDocument.documentElement) { parts.unshift(node.localName); break; }
    parts.unshift(node.parentElement ? `:nth-child(${[...node.parentElement.children].indexOf(node) + 1})` : node.localName);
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

/** 押すと何かが起きるはずの要素 */
export const controlOf = (target: Element) => target.closest<HTMLElement>("a, button, summary, label, [role=button], [role=tab], [role=menuitem], input, select, textarea");

/** 押した物の名前。見えている字を優先する */
export function labelOf(target: Element) {
  const named = controlOf(target) ?? target;
  const field = named as Partial<HTMLInputElement>;
  // label の無い checkbox は、並んでいる字で呼ぶ
  const shown = field.labels?.[0] ?? (field.type === "checkbox" || field.type === "radio" ? named.parentElement : null) ?? named;
  const text = (shown as Partial<HTMLElement>).innerText ?? shown.textContent;
  const label = text?.trim().split("\n")[0] || named.getAttribute("aria-label") || named.getAttribute("title") || named.getAttribute("placeholder") || named.localName;
  return label.length > 28 ? `${label.slice(0, 27)}…` : label;
}

/** 画面の document と全部の shadow root。debug mode 自身は除く */
export function* roots(root: Document | ShadowRoot): Generator<Document | ShadowRoot> {
  yield root;
  for (const node of root.querySelectorAll("*")) if (node.shadowRoot && node.localName !== TAG) yield* roots(node.shadowRoot);
}

/** その点の、いちばん内側の要素 */
export function hitIn(doc: Document, x: number, y: number): Element | null {
  let hit = doc.elementsFromPoint(x, y).find(({ localName }) => localName !== TAG) ?? null;
  for (let inner = hit?.shadowRoot?.elementFromPoint(x, y); hit && inner && inner !== hit; inner = hit.shadowRoot?.elementFromPoint(x, y)) hit = inner;
  return hit;
}
export const spotOf = (node: Element, page: string): { spot: Spot; html: string } => ({ spot: { page, at: pathOf(node), label: labelOf(node) }, html: node.outerHTML.slice(0, 300) });

/** 開き直す。ブラウザが入力欄を元の字で埋め直さないよう、先に空へ戻す */
export function reopen() {
  for (const root of roots(document)) {
    for (const field of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("input, textarea, select")) {
      if (field instanceof HTMLSelectElement) for (const option of field.options) option.selected = option.defaultSelected;
      else if (field.type !== "file") field.value = field.defaultValue;
      if (field instanceof HTMLInputElement) field.checked = field.defaultChecked;
    }
  }
  location.reload();
}

/** いちばん手前に置く。アプリの modal が開くと、その外は押せなくなるので中へ移る */
export function front(host: HTMLElement) {
  const home = [...document.querySelectorAll("dialog:modal")].at(-1) ?? document.documentElement;
  if (host.parentNode === home) return;
  home.append(host);
  host.popover = "manual";
  host.showPopover();
}
