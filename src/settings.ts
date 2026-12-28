// 右上の設定。どの画面にも効く、画面の大きさと theme。
import "@ui-sdk/web/popover";
import "@ui-sdk/web/radio";
import { html, nothing } from "lit";
import { icon } from "./ui.ts";
import type { Frame, SizeName, Theme } from "./types.ts";

export const SIZES: Record<SizeName, Frame["size"]> = {
  phone: { w: 390, h: 780 },
  tablet: { w: 768, h: 1024 },
  desktop: { w: 1280, h: 800 },
};

interface Look {
  size: SizeName | null;
  theme: Theme | null;
}
const AUTO = "auto";
const AXES: {
  id: keyof Look;
  title: string;
  options: [value: string, title: string, width?: number][];
}[] = [
  {
    id: "size",
    title: "Screen size",
    options: [
      [AUTO, "Window"],
      ["phone", "Phone", SIZES.phone.w],
      ["tablet", "Tablet", SIZES.tablet.w],
      ["desktop", "Desktop", SIZES.desktop.w],
    ],
  },
  {
    id: "theme",
    title: "Theme",
    options: [
      [AUTO, "System"],
      ["light", "Light"],
      ["dark", "Dark"],
    ],
  },
];

export const settings = (
  look: Look,
  pick: (change: Partial<Look>) => void,
  turned: (e: CustomEvent<{ value: boolean; reason: string }>) => void,
  open: boolean,
) =>
  html`<ui-popover
    class="corner top float"
    ?default-open=${open}
    @openchange=${turned}
    ><ui-popover-trigger
      ><button type="button" class="tool" aria-label="Settings">
        ${icon("tune")}
      </button></ui-popover-trigger
    ><ui-popover-content
      class="menu float"
      side="bottom"
      align="end"
      side-offset="10"
      collision-padding="10"
      aria-label="Settings"
      >${AXES.map(
        ({ id, title, options }) =>
          html`<ui-radio-group
            aria-label=${title}
            .value=${look[id] ?? AUTO}
            @valuechange=${(e: CustomEvent<{ value: string }>) =>
              pick({ [id]: e.detail.value === AUTO ? null : e.detail.value })}
            >${options.map(
              ([value, name, width]) =>
                html`<label
                  ><ui-radio value=${value}
                    ><ui-radio-indicator
                      >${icon("check")}</ui-radio-indicator
                    ></ui-radio
                  ><span>${name}</span
                  >${width ? html`<small>${width}</small>` : nothing}</label
                >`,
            )}</ui-radio-group
          >`,
      )}</ui-popover-content
    ></ui-popover
  >`;
