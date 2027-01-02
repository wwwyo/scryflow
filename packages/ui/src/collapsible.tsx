// 行の下を畳む所。面は持たない。高さは UI SDK が測った値に合わせて動かす。
import { CollapsiblePanel as UiPanel } from "@ui-sdk/react/collapsible";
import type { ComponentProps } from "react";
import { cn } from "./cn.ts";

export { Collapsible, CollapsibleTrigger } from "@ui-sdk/react/collapsible";

export function CollapsiblePanel({
  className,
  ...props
}: ComponentProps<typeof UiPanel>) {
  return (
    <UiPanel
      {...props}
      className={cn(
        "h-[var(--collapsible-panel-height)] overflow-hidden transition-[height,opacity] duration-200",
        "data-[starting-style]:h-0 data-[starting-style]:opacity-0",
        "data-[ending-style]:h-0 data-[ending-style]:opacity-0",
        className,
      )}
    />
  );
}
