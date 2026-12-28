// 要件の紙。Markdown に書いてある事だけを出す。俯瞰ではフローの左に、画面を開いている間は左の欄に、同じ物を出す。
import { html } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { textOf } from "./dom.ts";
import type { Spec } from "./flows.ts";
import { markdown } from "./markdown.ts";
import { icon } from "./ui.ts";

/** 紙の中の文を指すと、その文を渡す。離れたら null */
export type Light = (text: string | null) => void;

export const prose = (text: string) =>
  markdown(text).map((part) => unsafeHTML(part));
export const paper = ({ file, title, text }: Spec, light: Light) =>
  html`<header class="file">${icon("text")}${file}</header>
    <article
      class="prose"
      @pointerover=${({ target }: PointerEvent) => {
        const said =
          target instanceof Element && target.closest(".prose :is(li, p)");
        light(said ? textOf(said) : null);
      }}
      @pointerleave=${() => light(null)}
    >
      <h2>${title}</h2>
      ${prose(text)}
    </article>`;
