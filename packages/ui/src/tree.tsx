// 枝を開閉できる一覧。面は持たず、ガラスの面の上に載せる。Tab では1回だけ止まり、矢印で移る。
import {
  Tree as UiTree,
  TreeGroup,
  TreeItem as UiTreeItem,
  TreeItemIndicator as UiIndicator,
  TreeItemLabel as UiLabel,
} from "@ui-sdk/react/tree";
import type { ComponentProps } from "react";
import { cn } from "./cn.ts";

export { TreeGroup };
export const Tree = UiTree;

export function TreeItem({
  className,
  ...props
}: ComponentProps<typeof UiTreeItem>) {
  return (
    <UiTreeItem
      {...props}
      className={cn(
        "block outline-none [&:focus-visible>[data-slot=tree-label]]:shadow-[inset_0_0_0_2px_var(--lq-accent)]",
        className,
      )}
    />
  );
}

export function TreeItemLabel({
  className,
  ...props
}: ComponentProps<typeof UiLabel>) {
  return (
    <UiLabel
      {...props}
      className={cn(
        "flex h-8 cursor-default items-center gap-1.5 rounded-lg pr-2 pl-[calc((var(--tree-level,1)-1)*16px+4px)] text-[var(--lq-text)]",
        "hover:bg-[color-mix(in_srgb,var(--lq-highlight)_45%,transparent)]",
        "data-[current]:bg-[color-mix(in_srgb,var(--lq-text)_10%,transparent)] data-[current]:font-semibold",
        className,
      )}
    />
  );
}

/** 枝の矢印。開くと下を向く */
export function TreeItemIndicator({
  className,
  ...props
}: ComponentProps<typeof UiIndicator>) {
  return (
    <UiIndicator
      {...props}
      className={cn(
        "grid w-3.5 flex-none place-items-center text-[var(--lq-text-dim)] transition-[rotate] duration-200 data-[expanded]:rotate-90",
        className,
      )}
    />
  );
}
