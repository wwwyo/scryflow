import { LiquiGlass, type LiquiGlassProps } from "@liqui-design/glass";

export { LiquiGlass as Glass };
export type GlassProps = LiquiGlassProps;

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
