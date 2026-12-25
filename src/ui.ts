// 小さな部品。動きは UI SDK（https://ui-sdk.dev）、icon は Phosphor（https://phosphoricons.com）の bold
import "@ui-sdk/web/toolbar";
import "@ui-sdk/web/tooltip";
import { html, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import cursor from "@phosphor-icons/core/bold/cursor-bold.svg?raw";
import comment from "@phosphor-icons/core/bold/chat-bold.svg?raw";
import talk from "@phosphor-icons/core/bold/microphone-bold.svg?raw";
import panel from "@phosphor-icons/core/bold/sidebar-simple-bold.svg?raw";
import less from "@phosphor-icons/core/bold/minus-bold.svg?raw";
import more from "@phosphor-icons/core/bold/plus-bold.svg?raw";
import whole from "@phosphor-icons/core/bold/corners-out-bold.svg?raw";
import run from "@phosphor-icons/core/bold/play-bold.svg?raw";
import board from "@phosphor-icons/core/bold/squares-four-bold.svg?raw";
import next from "@phosphor-icons/core/bold/caret-right-bold.svg?raw";
import back from "@phosphor-icons/core/bold/caret-left-bold.svg?raw";
import feature from "@phosphor-icons/core/bold/cube-bold.svg?raw";
import flow from "@phosphor-icons/core/bold/flow-arrow-bold.svg?raw";
import page from "@phosphor-icons/core/bold/file-bold.svg?raw";
import check from "@phosphor-icons/core/bold/check-bold.svg?raw";
import close from "@phosphor-icons/core/bold/x-bold.svg?raw";
import again from "@phosphor-icons/core/bold/arrow-counter-clockwise-bold.svg?raw";

const ICONS = { cursor, comment, talk, panel, less, more, whole, run, board, next, back, feature, flow, page, check, close, again };
export type IconName = keyof typeof ICONS;
export const icon = (name: IconName) => html`<span class="icon" aria-hidden="true">${unsafeHTML(ICONS[name])}</span>`;

interface Tool { key?: string; pressed?: boolean; expanded?: boolean; side?: "top" | "bottom" | "left" | "right"; /** 名前をいつも見せる */ named?: boolean }
/** icon の道具。名前とキーは、乗せるか Tab で移ると出る */
export const tool = (name: IconName, label: string, go: () => void, { key, pressed, expanded, side = "top", named }: Tool = {}): TemplateResult => {
  // 押しても、アプリや書いている欄の焦点を取らないように、ui-toggle は使わない
  const press = html`<button type="button" class="tool ${named ? "named" : ""}" aria-label=${label} aria-pressed=${ifDefined(pressed === undefined ? undefined : pressed ? "true" : "false")} aria-expanded=${ifDefined(expanded === undefined ? undefined : expanded ? "true" : "false")} @click=${go}>${icon(name)}${named ? label : nothing}</button>`;
  return named && !key ? press : html`<ui-tooltip><ui-tooltip-trigger>${press}</ui-tooltip-trigger><ui-tooltip-content class="hint" side=${side} side-offset="8">${named ? nothing : label}${key ? html`<kbd>${key}</kbd>` : nothing}</ui-tooltip-content></ui-tooltip>`;
};
/** 帯の中の道具。Tab では帯に1回だけ止まり、矢印で移る */
export const inBar = (each: TemplateResult) => html`<ui-toolbar-button>${each}</ui-toolbar-button>`;
