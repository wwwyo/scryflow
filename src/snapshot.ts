import { createCache, createMirror, rebuildIntoSandboxedIframe, snapshot } from "rrweb-snapshot";
import { TAG, el, find, pathOf, roots } from "./dom.ts";
import type { Frame, Html, Shot, Take } from "./types.ts";

/** 今の画面を、script の無い HTML にする。debug mode 自身は写さない */
export function shoot(): Shot {
  // rrweb-snapshot は adoptedStyleSheets を写さないので、その間だけ style 要素にする
  const added = [...roots(document)].flatMap((root) => root.adoptedStyleSheets.map((sheet) => {
    const style = el("style", {}, [...sheet.cssRules].map(({ cssText }) => cssText).join("\n"));
    (root instanceof Document ? root.head : root).append(style);
    return style;
  }));
  const html = snapshot(document, { mirror: createMirror(), recordCanvas: true, blockSelector: TAG });
  for (const style of added) style.remove();
  if (!html || !("childNodes" in html)) throw new Error("画面を HTML にできませんでした");
  for (const node of html.childNodes) if ("childNodes" in node) node.childNodes = node.childNodes.filter((x: Html) => !("tagName" in x && x.tagName === TAG));
  settleCanvas(html);
  return { title: document.title || location.pathname, url: location.href, size: { w: innerWidth, h: innerHeight }, html, look: lookOf() };
}

/** script の動かない iframe では canvas が描かれないので、その時の絵にする */
function settleCanvas(node: Html) {
  if (!("childNodes" in node)) return;
  if ("tagName" in node && node.tagName === "canvas" && typeof node.attributes.rr_dataURL === "string") {
    node.tagName = "img";
    node.attributes.src = node.attributes.rr_dataURL;
    delete node.attributes.rr_dataURL;
  }
  for (const child of node.childNodes) settleCanvas(child);
}

export const scrolled = (): Take["scroll"] => [...roots(document)].flatMap((root) => [...root.querySelectorAll("*")])
  .filter((node) => node === document.scrollingElement || node.scrollTop || node.scrollLeft)
  .map((node) => ({ at: pathOf(node), x: node.scrollLeft, y: node.scrollTop }));

export const scroll = (places: Take["scroll"], doc?: Document) => {
  for (const { at, x, y } of places) find(at, doc)?.scrollTo({ left: x, top: y, behavior: "instant" });
};

/** snapshot を実寸の iframe で出す */
export function show(root: HTMLElement, { html, size, scroll: places, title }: Pick<Frame, "html" | "size" | "scroll" | "title">) {
  // rebuild は渡した物を書き換えるので、写しを渡す
  const { iframe } = rebuildIntoSandboxedIframe(structuredClone(html), {
    root, cache: createCache(), mirror: createMirror(), hackCss: false,
    iframeAttributes: { title, tabindex: "-1", scrolling: "no", style: `width:${size.w}px;height:${size.h}px` },
  });
  // rrweb-snapshot は script を noscript に替え、script の動かない iframe では noscript の中身が出る
  iframe.contentDocument?.head.append(el("style", {}, "noscript { display: none !important; }"));
  const settle = () => { if (iframe.contentDocument) scroll(places, iframe.contentDocument); };
  settle();
  requestAnimationFrame(settle);
  return iframe;
}

/** 見えている要素の、場所・大きさ・字・入力。残した時と同じ画面かを、これで比べる */
export const lookOf = () => [...roots(document)].flatMap((root) => [...root.querySelectorAll("*")])
  .filter((node) => node.localName !== TAG && node.checkVisibility())
  .map((node) => {
    const { x, y, width, height } = node.getBoundingClientRect();
    const words = [...node.childNodes].filter((child) => child instanceof Text).map((child) => child.data.trim()).join(" ");
    const input = node instanceof HTMLInputElement ? `${node.checked} ${node.type === "password" ? "" : node.value}` : node instanceof HTMLSelectElement || node instanceof HTMLTextAreaElement ? node.value : "";
    return [node.localName, node.getAttribute("class"), ...[x + scrollX, y + scrollY, width, height].map(Math.round), words, input].join("|");
  }).join("\n");
