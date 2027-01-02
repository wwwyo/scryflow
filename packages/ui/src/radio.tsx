// Liqui Design の Radio Group（https://liqui.design/docs/components/radio-group、MIT）を UI SDK の上に置き換えた物。
// 丸は面を持たない。選ぶと、色が付いて中に点が出る。
import {
  Radio as UiRadio,
  RadioGroup as UiRadioGroup,
  RadioIndicator,
} from "@ui-sdk/react/radio";
import type { ComponentProps } from "react";
import { cn } from "./cn.ts";

export function RadioGroup<T extends string = string>({
  className,
  ...props
}: ComponentProps<typeof UiRadioGroup<T>>) {
  return (
    <UiRadioGroup<T>
      {...props}
      className={cn("flex flex-col gap-3", className)}
    />
  );
}

export function Radio({ className, ...props }: ComponentProps<typeof UiRadio>) {
  return (
    <UiRadio
      {...props}
      className={cn(
        "inline-flex size-4 flex-none cursor-default items-center justify-center rounded-full border-none p-0 outline-none",
        "bg-[var(--lq-control)] shadow-[inset_0_0_0_1px_var(--lq-control-rim)]",
        "data-[checked]:bg-[var(--lq-accent)] data-[checked]:shadow-none",
        "focus-visible:shadow-[0_0_0_3.5px_color-mix(in_srgb,var(--lq-accent)_50%,transparent)]",
        "data-[disabled]:opacity-50",
        className,
      )}
    >
      <RadioIndicator className="block size-1.5 rounded-full bg-white" />
    </UiRadio>
  );
}

/** 丸と文を1つにまとめ、行のどこを押しても選べるようにする */
export function RadioLabel({ className, ...props }: ComponentProps<"label">) {
  return (
    <label
      {...props}
      className={cn(
        "flex cursor-default select-none items-center gap-1.5 text-[13px] font-medium text-[var(--lq-text)]",
        className,
      )}
    />
  );
}
