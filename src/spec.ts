// 要件の紙。俯瞰ではフローの左に、画面を開いている間は左の欄に、同じ物を出す。
import { html, nothing } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import type { Paper } from "./flows.ts";
import { markdown } from "./markdown.ts";
import { icon } from "./ui.ts";

export const prose = (text: string) =>
  markdown(text).map((part) => unsafeHTML(part));
/** open があれば、紙を押して開ける */
export const papers = (
  pages: Paper[],
  open?: (page: Paper, node: Element) => void,
) =>
  pages.map(
    (page) =>
      html`<article class="page">
        <header class="file">${icon("text")}${page.name}</header>
        <div class="prose">
          ${page.title ? html`<h2>${page.title}</h2>` : nothing}${prose(page.text)}
        </div>
        ${
          open
            ? html`<ui-button
                @action=${({ currentTarget }: Event) => {
                  const node =
                    currentTarget instanceof Element &&
                    currentTarget.closest(".page");
                  if (node) open(page, node);
                }}
                ><button
                  type="button"
                  class="face"
                  aria-label=${`Open ${page.name}`}
                ></button
              ></ui-button>`
            : nothing
        }
      </article>`,
  );
