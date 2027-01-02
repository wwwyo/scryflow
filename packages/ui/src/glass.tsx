// ガラスの面。中身は Liqui Design の kernel（@liqui-design/glass、MIT）で、ここでは shadow root の中でも使える形に整える。
import { LiquiGlass, type LiquiGlassProps } from "@liqui-design/glass";

export { LiquiGlass as Glass };
export type GlassProps = LiquiGlassProps;

/**
 * kernel は屈折の filter を、document.body の下の隠れた <svg> に1つにまとめる。
 * shadow root の中の面からは、外の filter を url(#id) で引けない。入れたアプリの DOM にも物が残る。
 * なので、その <svg> を root の中へ移す。kernel はつながっている限り同じ <svg> を使い続ける。
 */
export function keepFiltersIn(root: ShadowRoot) {
  const ours = (node: Node): node is SVGSVGElement =>
    node instanceof SVGSVGElement &&
    node.getAttribute("width") === "0" &&
    node.getAttribute("height") === "0" &&
    node.getAttribute("aria-hidden") === "true" &&
    node.style.pointerEvents === "none" &&
    node.children.length > 0 &&
    [...node.children].every(
      (child) =>
        child.localName === "filter" && child.id.startsWith("lq-refract-"),
    );
  const move = (node: Node) => {
    if (ours(node)) root.append(node);
  };
  const seen = new MutationObserver((changes) => {
    for (const { addedNodes } of changes) addedNodes.forEach(move);
  });
  // <head> の script から呼ばれると、まだ <body> が無い
  const watch = () => {
    seen.observe(document.body, { childList: true });
    [...document.body.children].forEach(move);
  };
  if (document.body) watch();
  else document.addEventListener("DOMContentLoaded", watch, { once: true });
  return () => {
    document.removeEventListener("DOMContentLoaded", watch);
    seen.disconnect();
  };
}
