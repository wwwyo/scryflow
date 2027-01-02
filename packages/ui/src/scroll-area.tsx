// Liqui Design の Scroll Area（https://liqui.design/docs/components/scroll-area、MIT）を UI SDK の上に置き換えた物。
// つまみがガラスの面で、後ろに溝は無い。上下の端は、先がある時だけ薄くする。
import {
  ScrollArea as UiScrollArea,
  ScrollAreaContent as UiContent,
  ScrollAreaScrollbar as UiScrollbar,
  ScrollAreaThumb as UiThumb,
  ScrollAreaViewport as UiViewport,
} from "@ui-sdk/react/scroll-area";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn.ts";
import { Glass, type GlassProps } from "./glass.tsx";

const THUMB_GLASS = {
  radius: 6,
  blur: 1,
  refraction: 16,
  bezel: 4,
} satisfies Partial<GlassProps>;

/** 中身が長ければ、その中だけ動く所。label は、読み上げる時の名前 */
export function ScrollArea({
  label,
  className,
  contentClassName,
  glass,
  children,
  ...props
}: Omit<ComponentProps<typeof UiScrollArea>, "children"> & {
  label: string;
  contentClassName?: string;
  glass?: Partial<GlassProps>;
  children?: ReactNode;
}) {
  return (
    <UiScrollArea
      {...props}
      className={cn(
        "group relative flex min-h-0 flex-1 flex-col overflow-hidden",
        className,
      )}
    >
      <UiViewport
        role="region"
        aria-label={label}
        className={cn(
          "min-h-0 flex-1 overscroll-contain",
          "[mask-image:linear-gradient(transparent,#000_var(--lq-fade-start,0px)_calc(100%-var(--lq-fade-end,0px)),transparent)]",
          "not-data-[at-y-start]:[--lq-fade-start:16px] not-data-[at-y-end]:[--lq-fade-end:16px]",
        )}
      >
        <UiContent className={cn("min-w-full", contentClassName)}>
          {children}
        </UiContent>
      </UiViewport>
      <UiScrollbar className="pointer-events-none w-3.5 p-[3px] opacity-0 transition-opacity duration-200 data-[visible]:pointer-events-auto data-[visible]:opacity-100">
        <UiThumb render={<Glass {...THUMB_GLASS} {...glass} />} />
      </UiScrollbar>
    </UiScrollArea>
  );
}
