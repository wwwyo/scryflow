// 要件の紙。俯瞰ではフローの左に、画面を開いている間は左の欄に、同じ物を出す。
import { html, nothing } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import type { Paper } from "./flows.ts";
import { markdown } from "./markdown.ts";
import { icon } from "./ui.ts";

export const prose = (text: string) =>
  markdown(text).map((part) => unsafeHTML(part));
export const papers = (pages: Paper[]) =>
  pages.map(
    ({ file, title, text }) =>
      html`<article class="page">
        ${file ? html`<header class="file">${icon("text")}${file}</header>` : nothing}
        <div class="prose">
          <h2>${title}</h2>
          ${prose(text)}
        </div>
      </article>`,
  );
