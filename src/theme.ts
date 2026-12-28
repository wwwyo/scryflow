// アプリの見た目を、OS の設定に関わらず light か dark にする。ブラウザは prefers-color-scheme を script から替えさせないので、CSS の条件の方を書き換える。
import { roots } from "./dom.ts";
import type { Theme } from "./types.ts";

let worn: Theme | null = null;

/** 条件を、いつも真か偽になる物に替える。幅の小数で元の名前を残し、もう一度替える時も戻す時も字だけで決まるようにする */
const ASKS =
  /\(\s*(?:prefers-color-scheme\s*:\s*(light|dark)|(?:min|max)-width\s*:\s*0?\.0([12])px)\s*\)/gi;
const media = (text: string) =>
  text.replace(ASKS, (_, name?: string, no?: string) => {
    const of = name?.toLowerCase() ?? (no === "1" ? "light" : "dark");
    return worn
      ? `(${of === worn ? "min" : "max"}-width: 0.0${of === "light" ? 1 : 2}px)`
      : `(prefers-color-scheme: ${of})`;
  });
/** 両方に対応している所だけ片方にする。知らない名前は無視されるので、両方だった印に使える */
const scheme = (text: string) =>
  text.includes("specflow") || (/\blight\b/.test(text) && /\bdark\b/.test(text))
    ? worn
      ? `${worn} specflow`
      : "light dark"
    : text;

function dress(sheet: CSSStyleSheet) {
  const list = (each: MediaList) => {
    const to = media(each.mediaText);
    if (to !== each.mediaText) each.mediaText = to;
  };
  const walk = (rules: CSSRuleList) => {
    for (const rule of rules) {
      const {
        media: asks,
        style,
        cssRules,
        styleSheet,
      } = rule as Partial<CSSMediaRule & CSSStyleRule & CSSImportRule>;
      if (asks) list(asks);
      const was = style?.getPropertyValue("color-scheme");
      if (style && was && scheme(was) !== was)
        style.setProperty(
          "color-scheme",
          scheme(was),
          style.getPropertyPriority("color-scheme"),
        );
      if (cssRules) walk(cssRules);
      if (styleSheet) dress(styleSheet);
    }
  };
  list(sheet.media);
  try {
    walk(sheet.cssRules);
  } catch {
    // 別の origin の CSS は読めない
  }
}
const set = (node: Element, name: string, to: (text: string) => string) => {
  const was = node.getAttribute(name) ?? "";
  if (to(was) !== was) node.setAttribute(name, to(was));
};
/** 替え終えた時の規則の数。CSS は後から足されるので、増えた物だけ替える */
let done = new WeakMap<CSSStyleSheet, number>();
function all() {
  for (const node of document.querySelectorAll("meta[name=color-scheme]"))
    set(node, "content", scheme);
  for (const root of roots(document)) {
    for (const node of root.querySelectorAll("source[media]"))
      set(node, "media", media);
    for (const sheet of [...root.styleSheets, ...root.adoptedStyleSheets]) {
      const count = () => {
        try {
          return sheet.cssRules.length;
        } catch {
          return 0;
        }
      };
      if (done.get(sheet) === count()) continue;
      dress(sheet);
      done.set(sheet, count());
    }
  }
}

/** アプリの script が聞いた条件。替えたら知らせる */
class Asked extends EventTarget {
  onchange: ((e: MediaQueryListEvent) => void) | null = null;
  readonly media: string;
  readonly #real: typeof matchMedia;
  #was: boolean;
  constructor(query: string, real: typeof matchMedia) {
    super();
    this.media = query;
    this.#real = real;
    this.#was = this.matches;
    real(query).addEventListener("change", () => this.tell());
  }
  get matches() {
    return this.#real(media(this.media)).matches;
  }
  tell() {
    const { matches } = this;
    if (matches === this.#was) return;
    this.#was = matches;
    const e = new MediaQueryListEvent("change", { matches, media: this.media });
    this.dispatchEvent(e);
    this.onchange?.(e);
  }
  addListener(go: EventListener) {
    this.addEventListener("change", go);
  }
  removeListener(go: EventListener) {
    this.removeEventListener("change", go);
  }
}
const asked = new Set<Asked>();

/** null なら OS の設定に従う */
export function wear(theme: Theme | null) {
  worn = theme;
  done = new WeakMap();
  all();
  for (const each of asked) each.tell();
}
/** アプリの script より先に呼ぶ */
export function dressed(theme: Theme | null) {
  const real = window.matchMedia.bind(window);
  window.matchMedia = (query) => {
    if (!/prefers-color-scheme/i.test(query)) return real(query);
    const answer = new Asked(query, real);
    asked.add(answer);
    return answer as unknown as MediaQueryList;
  };
  const again = () => {
    if (worn) all();
  };
  new MutationObserver(again).observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
  });
  document.addEventListener("load", again, true);
  wear(theme);
}
