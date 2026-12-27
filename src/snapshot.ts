import {
  createCache,
  createMirror,
  rebuildIntoSandboxedIframe,
  snapshot,
} from "rrweb-snapshot";
import { el, find, pathOf, roots, TAG } from "./dom.ts";
import type { Frame, Html, Take } from "./types.ts";

/** 今の画面を、script の無い HTML にする。debug mode 自身は写さない */
export function shoot(): Pick<Frame, "title" | "page" | "size" | "html"> {
  // rrweb-snapshot は adoptedStyleSheets を写さないので、その間だけ style 要素にする
  const added = [...roots(document)].flatMap((root) =>
    root.adoptedStyleSheets.map((sheet) => {
      const style = el(
        "style",
        {},
        [...sheet.cssRules].map(({ cssText }) => cssText).join("\n"),
      );
      (root instanceof Document ? root.head : root).append(style);
      return style;
    }),
  );
  const mirror = createMirror();
  const html = snapshot(document, {
    mirror,
    recordCanvas: true,
    blockSelector: TAG,
  });
  for (const style of added) style.remove();
  if (!html || !("childNodes" in html))
    throw new Error("Couldn’t capture the screen");
  settle(html, mirror);
  return {
    title: document.title || location.pathname,
    page: location.pathname,
    size: { w: innerWidth, h: innerHeight },
    html,
  };
}

/** debug mode 自身を除く。script の動かない iframe では canvas が描かれないので、その時の絵にする */
function settle(node: Html, mirror: ReturnType<typeof createMirror>) {
  if (!("childNodes" in node)) return;
  node.childNodes = node.childNodes.filter(
    (x: Html) => !("tagName" in x && x.tagName === TAG),
  );
  // 初めから付いていたチェックを外しても、checked の属性は残っている
  const live = mirror.getNode(node.id);
  if ("attributes" in node && live instanceof HTMLInputElement && !live.checked)
    delete node.attributes.checked;
  if (
    "tagName" in node &&
    node.tagName === "canvas" &&
    typeof node.attributes.rr_dataURL === "string"
  ) {
    node.tagName = "img";
    node.attributes.src = node.attributes.rr_dataURL;
    delete node.attributes.rr_dataURL;
  }
  for (const child of node.childNodes) settle(child, mirror);
}

export const scrolled = (): Take["scroll"] =>
  [...roots(document)]
    .flatMap((root) => [...root.querySelectorAll("*")])
    .filter(
      (node) =>
        node === document.scrollingElement || node.scrollTop || node.scrollLeft,
    )
    .map((node) => ({
      at: pathOf(node),
      x: node.scrollLeft,
      y: node.scrollTop,
    }));

export const scroll = (places: Take["scroll"], doc?: Document) => {
  for (const { at, x, y } of places)
    find(at, doc)?.scrollTo({ left: x, top: y, behavior: "instant" });
};

/** snapshot を実寸の iframe で出す */
export function show(
  root: HTMLElement,
  {
    html,
    size,
    scroll: places,
    title,
  }: Pick<Frame, "html" | "size" | "scroll" | "title">,
) {
  // rebuild は渡した物を書き換えるので、写しを渡す
  const { iframe } = rebuildIntoSandboxedIframe(structuredClone(html), {
    root,
    cache: createCache(),
    mirror: createMirror(),
    hackCss: false,
    iframeAttributes: {
      title,
      tabindex: "-1",
      scrolling: "no",
      style: `width:${size.w}px;height:${size.h}px`,
    },
  });
  // rrweb-snapshot は script を noscript に替え、script の動かない iframe では noscript の中身が出る
  iframe.contentDocument?.head.append(
    el("style", {}, "noscript { display: none !important; }"),
  );
  const move = () => {
    if (iframe.contentDocument) scroll(places, iframe.contentDocument);
  };
  move();
  requestAnimationFrame(move);
  return iframe;
}
