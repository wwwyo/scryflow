// Liqui Design の Toggle（https://liqui.design/docs/components/toggle、MIT）を UI SDK の上に置き換えた物。
import { Toggle as UiToggle } from "@ui-sdk/react/toggle";
import { createContext, use, type ComponentProps } from "react";
import { cn } from "./cn.ts";
import { Glass, type GlassProps } from "./glass.tsx";

/** 自分でガラスの面を持つか。帯（Toolbar）の上では持たない。面を重ねると、上の面は下の面の色を屈折する */
export const ToggleOwnsSurface = createContext(true);

const TOGGLE_GLASS = {
  radius: 12,
  blur: 1,
  refraction: 45,
  bezel: 11,
} satisfies Partial<GlassProps>;

const press =
  "inline-flex cursor-default select-none items-center justify-center gap-[7px] border-none bg-transparent px-[11px] py-[7px] font-[inherit] text-[13px] leading-tight font-medium whitespace-nowrap text-[var(--lq-text)] outline-none transition-[background-color,color] duration-150 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50";
const flat = cn(
  press,
  "lq-corner rounded-[var(--lq-item-radius)]",
  "hover:not-data-disabled:bg-[color-mix(in_srgb,var(--lq-highlight)_45%,transparent)]",
  "data-[pressed]:bg-[var(--lq-text)] data-[pressed]:text-[var(--lq-tint)] data-[pressed]:hover:bg-[var(--lq-text)]",
  "focus-visible:shadow-[inset_0_0_0_2px_var(--lq-accent)]",
);

export function Toggle({
  glass,
  className,
  ...props
}: ComponentProps<typeof UiToggle> & { glass?: Partial<GlassProps> }) {
  if (!use(ToggleOwnsSurface))
    return <UiToggle {...props} className={cn(flat, className)} />;
  return (
    <Glass
      {...TOGGLE_GLASS}
      {...glass}
      className="inline-flex transition-transform duration-150 has-[:active]:scale-[0.97] has-[:focus-visible]:shadow-[0_0_0_3.5px_color-mix(in_srgb,var(--lq-accent)_50%,transparent)]"
      contentClassName="flex"
    >
      <UiToggle
        {...props}
        className={cn(
          press,
          "grow rounded-[inherit] hover:not-data-disabled:bg-[color-mix(in_srgb,var(--lq-highlight)_40%,transparent)] data-[pressed]:bg-[color-mix(in_srgb,var(--lq-accent)_22%,transparent)]",
          className,
        )}
      />
    </Glass>
  );
}
