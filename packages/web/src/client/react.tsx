// React で描く所。Lit の画面の中に、所ごとに root を置く。部品は @scryflow/ui。
import { Button } from "@scryflow/ui/button";
import { Toggle, ToggleOwnsSurface } from "@scryflow/ui/toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@scryflow/ui/tooltip";
import type { ComponentProps, ComponentType } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { Theme } from "./types.ts";
import { ICONS, type IconName } from "./ui.ts";

const dark = matchMedia("(prefers-color-scheme: dark)");

/** at に View を描く。返す関数を、今の状態で呼ぶたびに描き直す。呼んだ時には、もう DOM に出ている */
export function seat<P extends object>(
  at: HTMLElement,
  View: ComponentType<P>,
) {
  const root = createRoot(at);
  let now: { props: P; theme: Theme | null } | undefined;
  const draw = () => {
    // ガラスの kernel は document.body を使う。<head> の script から始まると、まだ無い
    if (!now || !document.body) return;
    const { props, theme } = now;
    at.classList.toggle("dark", theme ? theme === "dark" : dark.matches);
    flushSync(() => root.render(<View {...props} />));
  };
  if (!document.body)
    document.addEventListener("DOMContentLoaded", draw, { once: true });
  dark.addEventListener("change", draw);
  return (props: P, theme: Theme | null) => {
    now = { props, theme };
    draw();
  };
}

export const Icon = ({ name }: { name: IconName }) => (
  <span
    className="icon"
    aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: ICONS[name] }}
  />
);

/** icon の道具。名前とキーは、乗せるか Tab で移ると出る。pressed を渡すと、押したままになる道具 */
export function Tool({
  name,
  label,
  go,
  hint,
  side = "top",
  pressed,
  className,
  ...props
}: {
  name: IconName;
  label: string;
  go: () => void;
  hint?: string;
  side?: ComponentProps<typeof TooltipContent>["side"];
  pressed?: boolean;
  className?: string;
} & Pick<ComponentProps<typeof Button>, "aria-expanded">) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          pressed === undefined ? (
            <Button
              {...props}
              className={className}
              variant="ghost"
              size="icon"
              aria-label={label}
              onClick={go}
            >
              <Icon name={name} />
            </Button>
          ) : (
            <ToggleOwnsSurface value={false}>
              <Toggle
                className={className}
                aria-label={label}
                pressed={pressed}
                onPressedChange={go}
              >
                <Icon name={name} />
              </Toggle>
            </ToggleOwnsSurface>
          )
        }
      />
      <TooltipContent side={side}>
        {label}
        {hint ? <kbd className="opacity-60">{hint}</kbd> : null}
      </TooltipContent>
    </Tooltip>
  );
}
