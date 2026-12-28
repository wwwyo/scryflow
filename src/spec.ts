// 要件の紙。俯瞰ではフローの左に、画面を開いている間は左の欄に、同じ物を出す。
import { html, nothing } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import type { Spec } from "./flows.ts";
import { markdown } from "./markdown.ts";
import { icon } from "./ui.ts";

/** 要素の要件を指すと、その文を渡す。離れたら null */
export type Light = (text: string | null) => void;

export const paper = ({ file, title, text, needs }: Spec, light: Light) =>
  html`<header class="file">${icon("page")}${file}</header>
    <article class="prose" @pointerleave=${() => light(null)}>
      <h2>${title}</h2>
      ${markdown(text).map((part) => unsafeHTML(part))}
      ${
        needs.length
          ? html`<ul class="needs">
              ${needs.map((need) => html`<li @pointerenter=${() => light(need)} @pointerleave=${() => light(null)}>${need}</li>`)}
            </ul>`
          : nothing
      }
    </article>`;
