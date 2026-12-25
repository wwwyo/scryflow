// 画面を 16px の升に分け、どの升に何が見えているかを数にする。2つの画面の違いを、違う升の割合で測る。
import { TAG } from "./dom.ts";

const CELL = 16;
/** とても長いページは、上からここまでで比べる */
const TALLEST = 1500;

export interface Grid { cols: number; rows: number; cells: Uint32Array }

const hash = (text: string) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h;
};
export interface Clip { left: number; top: number; right: number; bottom: number }
const CLEAR = "rgba(0, 0, 0, 0)";

export function gridOf(): Grid {
  const page = document.documentElement;
  const cols = Math.ceil(innerWidth / CELL);
  const rows = Math.min(TALLEST, Math.ceil(Math.max(page.scrollHeight, innerHeight) / CELL));
  const cells = new Uint32Array(cols * rows);
  const paint = (box: Clip, clip: Clip, stuck: boolean, look: string) => {
    // 画面に貼り付く物は、スクロールしても同じ升に入れる
    const [dx, dy] = stuck ? [0, 0] : [scrollX, scrollY];
    const [left, right] = [Math.max(0, Math.floor((Math.max(box.left, clip.left) + dx) / CELL)), Math.min(cols, Math.ceil((Math.min(box.right, clip.right) + dx) / CELL))];
    const [top, bottom] = [Math.max(0, Math.floor((Math.max(box.top, clip.top) + dy) / CELL)), Math.min(rows, Math.ceil((Math.min(box.bottom, clip.bottom) + dy) / CELL))];
    const mark = hash(look);
    for (let y = top; y < bottom; y++) for (let i = y * cols + left; i < y * cols + right; i++) cells[i] = Math.imul((cells[i] ?? 0) ^ mark, 16777619);
  };
  const range = document.createRange();
  const walk = (node: Element, clip: Clip, stuck: boolean) => {
    if (node.localName === TAG) return;
    const style = getComputedStyle(node);
    if (style.display === "none" || style.opacity === "0") return;
    const fixed = stuck || style.position === "fixed" || style.position === "sticky";
    const box = node.getBoundingClientRect();
    const seen = style.visibility === "visible";
    if (seen && box.width && box.height) {
      const back = style.backgroundColor === CLEAR && style.backgroundImage === "none" && style.boxShadow === "none" && style.borderTopWidth === "0px" ? "" : `${style.backgroundColor}${style.backgroundImage}${style.borderTopColor}`;
      const drawn = node instanceof SVGGeometryElement ? `${node.getAttribute("d")}${style.fill}${style.stroke}`
        : node instanceof HTMLInputElement ? (node.type === "password" ? "" : `${node.value}${node.checked}`)
        : node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement ? node.value
        : node instanceof HTMLImageElement ? node.currentSrc : "";
      if (back || drawn) paint(box, clip, fixed, back + drawn);
    }
    const inner = style.overflowX === "visible" || node === page || node === document.body ? clip
      : { left: Math.max(clip.left, box.left), top: Math.max(clip.top, box.top), right: Math.min(clip.right, box.right), bottom: Math.min(clip.bottom, box.bottom) };
    for (const child of (node.shadowRoot ?? node).childNodes) {
      if (child instanceof Element) walk(child, inner, fixed);
      else if (seen && child instanceof Text && child.data.trim()) {
        range.selectNodeContents(child);
        paint(range.getBoundingClientRect(), inner, fixed, child.data.trim() + style.color);
      }
    }
  };
  walk(page, { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity }, false);
  return { cols, rows, cells };
}

const screenful = ({ w, h }: { w: number; h: number }) => Math.ceil(w / CELL) * Math.ceil(h / CELL);

/** 違う升の数を、画面1つ分を1として返す。rows を渡せば、その行だけを見る */
export function differ(a: Grid, b: Grid, size: { w: number; h: number }, only?: { from: number; to: number }) {
  if (a.cols !== b.cols) return 1;
  let count = 0;
  const end = Math.max(a.cells.length, b.cells.length);
  for (let i = only ? Math.max(0, only.from * a.cols) : 0; i < (only ? Math.min(end, only.to * a.cols) : end); i++) if ((a.cells[i] ?? 0) !== (b.cells[i] ?? 0)) count++;
  return count / screenful(size);
}
/** 見なくて良い所を消した物。箱はページの中の位置 */
export function without({ cols, rows, cells }: Grid, boxes: Clip[]): Grid {
  const left = cells.slice();
  for (const box of boxes) for (let y = Math.floor(box.top / CELL); y < Math.min(rows, Math.ceil(box.bottom / CELL)); y++) left.fill(0, y * cols + Math.floor(box.left / CELL), y * cols + Math.min(cols, Math.ceil(box.right / CELL)));
  return { cols, rows, cells: left };
}
/** いま見えている行 */
export const visible = () => ({ from: Math.floor(scrollY / CELL), to: Math.ceil((scrollY + innerHeight) / CELL) });
