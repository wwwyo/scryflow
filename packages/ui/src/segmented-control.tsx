// Liqui Design の Tabs（https://liqui.design/docs/components/tabs、MIT）の帯を、UI SDK の SegmentedControl の上に置き換えた物。
// 溝は平らで、選んだ所へ滑る印がガラスの面。印の大きさが変わると屈折の絵を作り直すので、項目は同じ幅にする。
import {
  SegmentedControl as UiSegmentedControl,
  SegmentedControlIndicator as UiIndicator,
  SegmentedControlItem as UiItem,
} from "@ui-sdk/react/segmented-control";
import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { cn } from "./cn.ts";
import { Glass, type GlassProps } from "./glass.tsx";

const RADIUS = 11;
const ITEM_H = 30;
const INDICATOR_GLASS = {
  radius: RADIUS,
  blur: 1,
  refraction: 44,
  bezel: 11,
} satisfies Partial<GlassProps>;
// 溝の角は、印の角に、間の 3px を足した物
const corners = {
  "--lq-seg-drawn": `calc(${RADIUS}px * var(--lq-corner-k))`,
  "--lq-seg-r": `min(var(--lq-seg-drawn), ${ITEM_H / 2}px)`,
  "--lq-seg-corner": `superellipse(calc(1.5 + 0.5 * sign(${ITEM_H / 2 - 0.5}px - var(--lq-seg-drawn))))`,
} as CSSProperties;

export function SegmentedControl<T extends string = string>({
  glass,
  className,
  style,
  children,
  ...props
}: Omit<ComponentProps<typeof UiSegmentedControl<T>>, "children"> & {
  glass?: Partial<GlassProps>;
  children?: ReactNode;
}) {
  return (
    <UiSegmentedControl<T>
      {...props}
      style={{ ...corners, ...(style as CSSProperties) }}
      className={cn(
        "relative isolate flex w-full p-[3px]",
        "rounded-[calc(var(--lq-seg-r)+3px)] [corner-shape:var(--lq-seg-corner)]",
        "bg-[color-mix(in_srgb,var(--lq-text)_10%,transparent)]",
        "shadow-[inset_0_1px_2px_color-mix(in_srgb,var(--lq-text)_12%,transparent),inset_0_0_0_0.5px_var(--lq-rim-lo)]",
        className,
      )}
    >
      <UiIndicator
        className={cn(
          "absolute top-[var(--segmented-control-indicator-top)] left-0 z-0",
          "h-[var(--segmented-control-indicator-height)] w-[var(--segmented-control-indicator-width)]",
          "[translate:var(--segmented-control-indicator-left)]",
          "transition-[translate] duration-[220ms] ease-[cubic-bezier(0.3,1.05,0.35,1)]",
          "data-[activation-direction=none]:transition-none",
        )}
        render={<Glass {...INDICATOR_GLASS} {...glass} />}
      />
      {children}
    </UiSegmentedControl>
  );
}

export function SegmentedControlItem({
  className,
  ...props
}: ComponentProps<typeof UiItem>) {
  return (
    <UiItem
      {...props}
      className={cn(
        "relative z-1 flex flex-1 cursor-default select-none items-center justify-center gap-1.5",
        "rounded-[var(--lq-seg-r)] [corner-shape:var(--lq-seg-corner)] border-none bg-transparent px-3.5 py-[7px]",
        "font-[inherit] text-[13px] leading-tight font-medium whitespace-nowrap",
        "text-[var(--lq-text-dim)] outline-none transition-colors duration-150",
        "hover:text-[var(--lq-text)] data-[checked]:text-[var(--lq-text)]",
        "focus-visible:shadow-[inset_0_0_0_2px_var(--lq-accent)]",
        "data-[disabled]:opacity-45",
        className,
      )}
    />
  );
}
