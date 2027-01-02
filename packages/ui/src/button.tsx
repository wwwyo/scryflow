// Liqui Design の Button（https://liqui.design/docs/components/button、MIT）を UI SDK の上に置き換えた物。
// glass は奥を屈折する面、accent と danger は意味を持つ色の平らな面、ghost は面の上に載せる、面を持たない物。
import { Button as UiButton } from "@ui-sdk/react/button";
import type { ComponentProps, CSSProperties } from "react";
import { cn } from "./cn.ts";
import { Glass, type GlassProps } from "./glass.tsx";

const BUTTON_GLASS = {
  radius: 14,
  blur: 1,
  refraction: 45,
  bezel: 11,
} satisfies Partial<GlassProps>;

const SIZE = {
  sm: "gap-1.5 px-3.5 py-1.5 text-[13px] leading-tight",
  md: "gap-[7px] px-[18px] py-[10px] text-[13px] leading-tight",
  icon: "size-8 flex-none p-0",
};
const SOLID_HEIGHT = { sm: 28, md: 36, icon: 32 };
const SOLID = {
  accent:
    "bg-[var(--lq-accent)] hover:not-data-disabled:bg-[color-mix(in_srgb,white_14%,var(--lq-accent))] focus-visible:outline-[color-mix(in_srgb,var(--lq-accent)_70%,transparent)]",
  danger:
    "bg-[var(--lq-danger)] hover:not-data-disabled:bg-[color-mix(in_srgb,white_14%,var(--lq-danger))] focus-visible:outline-[color-mix(in_srgb,var(--lq-danger)_70%,transparent)]",
};
const base =
  "inline-flex cursor-default select-none items-center justify-center border-none font-medium whitespace-nowrap outline-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50";

export interface ButtonProps extends ComponentProps<typeof UiButton> {
  variant?: "glass" | "accent" | "danger" | "ghost";
  size?: "sm" | "md" | "icon";
  /** ガラスの面の値を変える。平らな面では radius だけが効く */
  glass?: Partial<GlassProps>;
}

export function Button({
  variant = "glass",
  size = "md",
  glass,
  className,
  style,
  ...props
}: ButtonProps) {
  if (variant === "ghost")
    return (
      <UiButton
        {...props}
        style={style}
        className={cn(
          base,
          "lq-corner rounded-[var(--lq-item-radius,10px)] bg-transparent text-[var(--lq-text)] transition-[background-color,scale] duration-150 active:scale-[0.97]",
          "hover:not-data-disabled:bg-[color-mix(in_srgb,var(--lq-highlight)_45%,transparent)] focus-visible:shadow-[inset_0_0_0_2px_var(--lq-accent)]",
          SIZE[size],
          className,
        )}
      />
    );
  if (variant !== "glass")
    return (
      <UiButton
        {...props}
        style={
          {
            "--lq-r": `${glass?.radius ?? BUTTON_GLASS.radius}px`,
            "--lq-h": `${SOLID_HEIGHT[size]}px`,
            ...(style as CSSProperties),
          } as CSSProperties
        }
        className={cn(
          base,
          "lq-squircle text-white transition-[background-color,transform] duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-[3px]",
          SOLID[variant],
          SIZE[size],
          className,
        )}
      />
    );
  // ガラスの面は重ねた層でできていて、<button> の中には置けない。面を外側に、本物の <button> を中に置く
  return (
    <Glass
      {...BUTTON_GLASS}
      {...glass}
      className="inline-flex transition-[transform,box-shadow] duration-150 has-[:active]:scale-[0.97] has-[:focus-visible]:shadow-[0_0_0_3.5px_color-mix(in_srgb,var(--lq-accent)_50%,transparent)]"
      contentClassName="flex"
    >
      <UiButton
        {...props}
        style={style}
        className={cn(
          base,
          "grow rounded-[inherit] bg-transparent text-[var(--lq-text)] hover:not-data-disabled:bg-[color-mix(in_srgb,var(--lq-highlight)_40%,transparent)]",
          SIZE[size],
          className,
        )}
      />
    </Glass>
  );
}
