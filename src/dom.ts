import type { Path } from "./types.ts";

export const TAG = "debug-mode";

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
};
export const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

export function pathOf(target: Element): Path {
  const root = target.getRootNode();
  const parts: string[] = [];
  for (let node: Element | null = target; node; node = node.parentElement) {
    const id = node.id && `#${CSS.escape(node.id)}`;
    if (id && (root instanceof Document || root instanceof ShadowRoot) && root.querySelectorAll(id).length === 1) { parts.unshift(id); break; }
    // html の子には debug mode 自身も入るので、順番では数えない
    if (node.parentElement === document.documentElement) { parts.unshift(node.localName); break; }
    parts.unshift(node.parentElement ? `:nth-child(${[...node.parentElement.children].indexOf(node) + 1})` : node.localName);
  }
  const here = parts.join(" > ");
  return root instanceof ShadowRoot ? [...pathOf(root.host), here] : [here];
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

/** 押した物の名前。見えている字を優先する */
export function labelOf(target: Element) {
  const named = target.closest("a, button, summary, label, [role=button], [role=tab], [role=menuitem], input, select, textarea") ?? target;
  const shown = named instanceof HTMLInputElement ? named.labels?.[0] ?? named : named;
  const text = shown instanceof HTMLElement ? shown.innerText : shown.textContent;
  const label = text?.trim().split("\n")[0] || named.getAttribute("aria-label") || named.getAttribute("title") || named.getAttribute("placeholder") || named.localName;
  return label.length > 28 ? `${label.slice(0, 27)}…` : label;
}

/** 画面の document と全部の shadow root。debug mode 自身は除く */
export function* roots(root: Document | ShadowRoot): Generator<Document | ShadowRoot> {
  yield root;
  for (const node of root.querySelectorAll("*")) if (node.shadowRoot && node.localName !== TAG) yield* roots(node.shadowRoot);
}
