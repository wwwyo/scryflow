// 要件の紙。俯瞰ではフローの左に、画面を開いている間は左の欄に、同じ物を出す。
import { html } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { markdown } from "./markdown.ts";
import { icon } from "./ui.ts";

export interface Spec {
  /** ファイルの名前 */
  file: string;
  title: string;
  text: string;
}
/** 要件の文を指すと、その名前を渡す。離れたら null */
export type Light = (need: string | null) => void;

const itemAt = (e: Event) =>
  e.target instanceof Element
    ? e.target.closest<HTMLElement>("[data-need]")
    : null;
export const paper = ({ file, title, text }: Spec, light: Light) =>
  html`<header class="file">${icon("page")}${file}</header>
    <article
      class="prose"
      @pointerover=${(e: Event) => light(itemAt(e)?.dataset.need ?? null)}
      @pointerleave=${() => light(null)}
    >
      <h2>${title}</h2>
      ${markdown(text).map((part) => unsafeHTML(part))}
    </article>`;
