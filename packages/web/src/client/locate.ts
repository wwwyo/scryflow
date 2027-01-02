// 画面の要素を、役割や見えている字で探す。
import { computeAccessibleName, getRole } from "dom-accessibility-api";
import type {
  RoleOptions,
  TextMatch,
  TextOptions,
} from "../../types/index.d.ts";
import { roots, textOf, words } from "./dom.ts";

export type Query = { in?: Query } & (
  | { by: "css"; selector: string }
  | { by: "role"; role: string; name?: TextMatch; options?: RoleOptions }
  | {
      by: "text" | "label" | "placeholder" | "testid";
      text: TextMatch;
      options?: TextOptions;
    }
  | {
      by: "filter";
      hasText?: TextMatch;
      hasNotText?: TextMatch;
      has?: Query;
      hasNot?: Query;
    }
  | { by: "nth"; at: number }
);

export const matches = (text: string, want: TextMatch, exact = true) =>
  typeof want === "string"
    ? exact
      ? words(text) === words(want)
      : words(text).toLowerCase().includes(words(want).toLowerCase())
    : new RegExp(want).test(words(text));
const plain = (node: Element) => words(node.textContent ?? "");
const seen = (node: Element) =>
  node.checkVisibility({ visibilityProperty: true });

/** 中の要素。shadow root の中も見る */
function* under(
  root: Document | Element,
  selector: string,
): Generator<Element> {
  if (root instanceof Document)
    for (const each of roots(root)) yield* each.querySelectorAll(selector);
  else {
    yield* root.querySelectorAll(selector);
    for (const node of [root, ...root.querySelectorAll("*")])
      if (node.shadowRoot)
        for (const each of roots(node.shadowRoot))
          yield* each.querySelectorAll(selector);
  }
}
const named = (node: Element) =>
  [...((node as Partial<HTMLInputElement>).labels ?? [])].map(plain).concat(
    node.getAttribute("aria-label") ?? [],
    ...(node.getAttribute("aria-labelledby")?.split(/\s+/) ?? []).map((id) => {
      const by = node.ownerDocument.getElementById(id);
      return by ? plain(by) : [];
    }),
  );

function role(
  node: Element,
  { role: want, name, options = {} }: Extract<Query, { by: "role" }>,
) {
  const own = getRole(node);
  if (
    (own === "img" ? "image" : own) !== (want === "img" ? "image" : want) ||
    !seen(node) ||
    node.closest("[aria-hidden=true]")
  )
    return false;
  const { level, checked, expanded, disabled, exact } = options;
  const field = node as Partial<HTMLInputElement>;
  return (
    (level === undefined ||
      level ===
        Number(node.getAttribute("aria-level") ?? node.localName.slice(1))) &&
    (checked === undefined || checked === ticked(node)) &&
    (expanded === undefined ||
      String(expanded) === node.getAttribute("aria-expanded")) &&
    (disabled === undefined ||
      disabled ===
        Boolean(
          field.disabled || node.getAttribute("aria-disabled") === "true",
        )) &&
    (name === undefined || matches(computeAccessibleName(node), name, exact))
  );
}
export const ticked = (node: Element) =>
  (node as Partial<HTMLInputElement>).checked ??
  node.getAttribute("aria-checked") === "true";

export function all(query: Query, doc: Document): Element[] {
  const roots = query.in ? all(query.in, doc) : [doc];
  const every = (selector: string) => [
    ...new Set(roots.flatMap((root) => [...under(root, selector)])),
  ];
  const nodes = roots.filter((x) => x instanceof Element);
  switch (query.by) {
    case "css":
      return every(query.selector);
    case "role":
      return every("*").filter((node) => role(node, query));
    case "filter": {
      const holds = (node: Element, inner: Query) =>
        all(inner, doc).some((x) => x !== node && node.contains(x));
      const { hasText, hasNotText, has, hasNot } = query;
      return nodes.filter(
        (node) =>
          (hasText === undefined || matches(textOf(node), hasText, false)) &&
          (hasNotText === undefined ||
            !matches(textOf(node), hasNotText, false)) &&
          (!has || holds(node, has)) &&
          (!hasNot || !holds(node, hasNot)),
      );
    }
    case "nth":
      return [nodes.at(query.at)].filter((x) => x !== undefined);
    default: {
      const { by, text, options = {} } = query;
      const fits = (said: string) => matches(said, text, options.exact);
      const found =
        by === "label"
          ? every(
              "input, textarea, select, button, [aria-label], [aria-labelledby]",
            ).filter((node) => named(node).some(fits))
          : by === "placeholder"
            ? every("[placeholder]").filter((node) =>
                fits(node.getAttribute("placeholder") ?? ""),
              )
            : by === "testid"
              ? every("[data-testid]").filter((node) =>
                  fits(node.getAttribute("data-testid") ?? ""),
                )
              : // 同じ字を持つ要素が入れ子なら、いちばん内側
                every(
                  "*:not(script, style, noscript, template, head, head *)",
                ).filter(
                  (node) =>
                    fits(plain(node)) &&
                    ![...node.children].some((x) => fits(plain(x))),
                );
      return options.visible ? found.filter(seen) : found;
    }
  }
}

/** だめだった時に出す、書いたとおりの形 */
export function written(query: Query): string {
  const text = (x: TextMatch) => (typeof x === "string" ? `“${x}”` : String(x));
  const inner = query.in && written(query.in);
  if (query.by === "nth")
    return `${query.at < 0 ? "last" : `#${query.at + 1}`} of ${inner}`;
  if (query.by === "filter")
    return `${inner}${query.hasText === undefined ? "" : ` with ${text(query.hasText)}`}`;
  const own =
    query.by === "css"
      ? query.selector
      : query.by === "role"
        ? `${query.role}${query.name === undefined ? "" : ` ${text(query.name)}`}`
        : text(query.text);
  return inner ? `${own} in ${inner}` : own;
}
