// Liqui Design の Tooltip（MIT）の形を UI SDK の上に置き換えた物: https://github.com/leefanv/liqui-design
import {
  Tooltip,
  TooltipContent as UiTooltipContent,
  TooltipTrigger,
} from "@ui-sdk/react/tooltip";
import type { ComponentProps } from "react";
import { cn } from "./cn.ts";
import { Glass, type GlassProps } from "./glass.tsx";

const TIP_GLASS = {
  radius: 10,
  blur: 2,
  refraction: 40,
  bezel: 8,
  frost: 0.8,
} satisfies Partial<GlassProps>;

export { Tooltip, TooltipTrigger };

export function TooltipContent({
  glass,
  className,
  children,
  sideOffset = 8,
  ...props
}: ComponentProps<typeof UiTooltipContent> & { glass?: Partial<GlassProps> }) {
  return (
    <UiTooltipContent
      sideOffset={sideOffset}
      {...props}
      className={cn(
        "pointer-events-none transition-opacity duration-150 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0",
        className,
      )}
      render={
        <Glass
          {...TIP_GLASS}
          {...glass}
          contentClassName="flex items-center gap-2 px-2.5 py-1.5 text-[12px] leading-tight font-medium whitespace-nowrap text-[var(--lq-text)]"
        />
      }
    >
      {children}
    </UiTooltipContent>
  );
}
