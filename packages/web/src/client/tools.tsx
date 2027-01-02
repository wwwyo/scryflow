// 下の真ん中の道具。帯は @scryflow/ui のガラスの面で、Lit の画面の中に React の root を1つ置く。
import { keepFiltersIn } from "@scryflow/ui/glass";
import { Toggle } from "@scryflow/ui/toggle";
import { Toolbar, ToolbarButton } from "@scryflow/ui/toolbar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@scryflow/ui/tooltip";
import { createRoot } from "react-dom/client";
import type { Theme } from "./types.ts";
import { ICONS, type IconName } from "./ui.ts";

interface Tools {
  theme: Theme | null;
  commenting: boolean;
  overview: boolean;
  comment: () => void;
  look: () => void;
}

const Icon = ({ name }: { name: IconName }) => (
  <span
    className="icon"
    aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: ICONS[name] }}
  />
);

function Bar({ commenting, overview, comment, look }: Tools) {
  return (
    <Toolbar aria-label="Tools">
      <Tooltip>
        <TooltipTrigger
          render={
            <Toggle pressed={commenting} onPressedChange={comment}>
              <Icon name="comment" />
              Comment
            </Toggle>
          }
        />
        <TooltipContent>
          <kbd>⌥C</kbd>
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          render={
            <ToolbarButton onClick={look}>
              <Icon name={overview ? "cursor" : "board"} />
              {overview ? "Back to app" : "Overview"}
            </ToolbarButton>
          }
        />
        <TooltipContent>
          <kbd>⌥V</kbd>
        </TooltipContent>
      </Tooltip>
    </Toolbar>
  );
}

const dark = matchMedia("(prefers-color-scheme: dark)");

/** at に道具を描く。返す関数を、今の状態で呼ぶたびに描き直す */
export function tools(at: HTMLElement, shadow: ShadowRoot) {
  keepFiltersIn(shadow);
  const root = createRoot(at);
  let now: Tools | undefined;
  const draw = () => {
    // ガラスの kernel は document.body を使う。<head> の script から始まると、まだ無い
    if (!now || !document.body) return;
    at.classList.toggle(
      "dark",
      now.theme ? now.theme === "dark" : dark.matches,
    );
    root.render(<Bar {...now} />);
  };
  if (!document.body)
    document.addEventListener("DOMContentLoaded", draw, { once: true });
  dark.addEventListener("change", draw);
  return (next: Tools) => {
    now = next;
    draw();
  };
}
