// Liqui Design の Toolbar（https://liqui.design/docs/components/toolbar、MIT）を UI SDK の上に置き換えた物。
// 帯がガラスの面で、上に載る物は平ら。
import {
  Toolbar as UiToolbar,
  ToolbarButton as UiToolbarButton,
  ToolbarSeparator as UiToolbarSeparator,
} from "@ui-sdk/react/toolbar";
import type { ComponentProps } from "react";
import { cn } from "./cn.ts";
import { Glass, type GlassProps } from "./glass.tsx";
import { ToggleOwnsSurface } from "./toggle.tsx";

const STRIP_GLASS = {
  radius: 16,
  blur: 1,
  refraction: 70,
  bezel: 15,
} satisfies Partial<GlassProps>;

const item =
  "inline-flex cursor-default select-none items-center justify-center gap-[7px] lq-corner rounded-[var(--lq-item-radius)] border-none bg-transparent px-[11px] py-[7px] font-[inherit] text-[13px] leading-tight font-medium whitespace-nowrap text-[var(--lq-text)] no-underline outline-none transition-[background-color,color] duration-150 hover:not-data-disabled:bg-[color-mix(in_srgb,var(--lq-highlight)_45%,transparent)] focus-visible:shadow-[inset_0_0_0_2px_var(--lq-accent)] data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50";

export function Toolbar({
  glass,
  className,
  children,
  ...props
}: ComponentProps<typeof UiToolbar> & { glass?: Partial<GlassProps> }) {
  return (
    <ToggleOwnsSurface value={false}>
      <UiToolbar
        {...props}
        className={cn("group inline-flex max-w-full", className)}
        render={
          <Glass
            {...STRIP_GLASS}
            {...glass}
            // data-orientation は root に付くので、中身を並べる所は group 越しに読む
            contentClassName="flex items-center gap-1 p-[5px] lq-nest [--lq-inset:5px] [--lq-item-h:30px] group-data-[orientation=vertical]:flex-col group-data-[orientation=vertical]:items-stretch"
          />
        }
      >
        {children}
      </UiToolbar>
    </ToggleOwnsSurface>
  );
}

export function ToolbarButton({
  className,
  ...props
}: ComponentProps<typeof UiToolbarButton>) {
  return <UiToolbarButton {...props} className={cn(item, className)} />;
}

export function ToolbarSeparator({
  className,
  ...props
}: ComponentProps<typeof UiToolbarSeparator>) {
  return (
    <UiToolbarSeparator
      {...props}
      className={cn(
        "flex-none bg-[color-mix(in_srgb,var(--lq-text)_14%,transparent)]",
        "data-[orientation=vertical]:mx-1 data-[orientation=vertical]:h-5 data-[orientation=vertical]:w-px",
        "data-[orientation=horizontal]:my-1 data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full",
        className,
      )}
    />
  );
}
