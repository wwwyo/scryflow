// 機能の要件の紙と、画面とフローに付ける note。俯瞰でも、画面を開いている間の左の欄でも、同じ物を出す。
import { html, nothing } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { type Paper, paperOf } from "./flows.ts";
import { markdown } from "./markdown.ts";
import { icon } from "./ui.ts";
import type { Note } from "./types.ts";

export const prose = (text: string) =>
  markdown(text).map((part) => unsafeHTML(part));
type Open = (page: Paper, node: Element) => void;
/** 全体を押せるようにする */
const face = (name: string, go: (node: Element) => void) =>
  html`<ui-button
    @action=${({ currentTarget }: Event) => {
      const node =
        currentTarget instanceof Element && currentTarget.parentElement;
      if (node) go(node);
    }}
    ><button type="button" class="face" aria-label=${name}></button
  ></ui-button>`;

/** open があれば、紙を押して開ける */
export const sheetOf = (page: Paper, open?: Open) =>
  html`<article class="page">
    <header class="file">${icon("text")}${page.name}</header>
    <div class="prose">
      ${page.title ? html`<h2>${page.title}</h2>` : nothing}${prose(page.text)}
    </div>
    ${open ? face(`Open ${page.name}`, (node) => open(page, node)) : nothing}
  </article>`;

export interface Said {
  note: Note;
  /** 書いてある所の名前 */
  at: string;
  /** 書いてある画面の id。フローに書いた物なら無い */
  screen?: string;
}
/** 長い物は始めだけを出す */
const isLong = ({ path, text }: Note) =>
  Boolean(path) || text.length > 160 || text.includes("\n\n");
export function noteOf(
  { note, at }: Said,
  {
    open,
    mark,
  }: {
    open?: Open;
    /** 指している間は true */
    mark?: (on: boolean) => void;
  } = {},
) {
  const { must, name } = note;
  const page = paperOf(note, at);
  const title = name ?? page.title ?? (note.path && page.name);
  const long = open && isLong(note);
  return html`<div
    class="note ${must ? "must" : ""} ${long ? "long" : ""}"
    @pointerenter=${() => mark?.(true)}
    @pointerleave=${() => mark?.(false)}
  >
    ${must ? icon("check") : nothing}
    <div class="prose">
      ${title ? html`<h3>${title}</h3>` : nothing}${prose(page.text)}
    </div>
    ${long ? face(`Open ${page.name}`, (node) => open(page, node)) : nothing}
  </div>`;
}
