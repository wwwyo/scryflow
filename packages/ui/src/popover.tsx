// Liqui Design の Popover（https://liqui.design/docs/components/popover、MIT）を UI SDK の上に置き換えた物。
// 浮いた面は、奥を強く屈折する、持ち上がったガラス。
import {
  Popover,
  PopoverContent as UiPopoverContent,
  PopoverTrigger,
} from "@ui-sdk/react/popover";
import type { ComponentProps } from "react";
import { cn } from "./cn.ts";
import { Glass, type GlassProps } from "./glass.tsx";

const POPUP_GLASS = {
  elevated: true,
  radius: 18,
  blur: 1,
  refraction: 120,
  bezel: 24,
} satisfies Partial<GlassProps>;

export { Popover, PopoverTrigger };

export function PopoverContent({
  glass,
  className,
  contentClassName,
  sideOffset = 10,
  collisionPadding = 12,
  children,
  ...props
}: ComponentProps<typeof UiPopoverContent> & {
  glass?: Partial<GlassProps>;
  contentClassName?: string;
}) {
  return (
    <UiPopoverContent
      sideOffset={sideOffset}
      collisionPadding={collisionPadding}
      {...props}
      className={cn(
        "origin-[var(--transform-origin)] transition-[opacity,scale] duration-150 ease-[cubic-bezier(0.3,1.05,0.35,1)]",
        "data-[starting-style]:scale-[0.97] data-[starting-style]:opacity-0",
        "data-[ending-style]:scale-[0.97] data-[ending-style]:opacity-0",
        className,
      )}
      render={
        <Glass
          {...POPUP_GLASS}
          {...glass}
          contentClassName={cn(
            "p-4 text-[13px] text-[var(--lq-text)]",
            contentClassName,
          )}
        />
      }
    >
      {children}
    </UiPopoverContent>
  );
}
