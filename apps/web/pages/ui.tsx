// 部品（@scryflow/ui）の見本。ガラスは奥に模様が無いと見えないので、色の帯の上に置く。
import "@scryflow/ui/styles.css";
import { Button } from "@scryflow/ui/button";
import { Toggle } from "@scryflow/ui/toggle";
import { Toolbar, ToolbarButton, ToolbarSeparator } from "@scryflow/ui/toolbar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@scryflow/ui/tooltip";

export default function UiPage() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeContent: "center",
        justifyItems: "center",
        gap: 28,
        background:
          "repeating-linear-gradient(45deg, #e11d48 0 18px, #facc15 18px 36px, #0ea5e9 36px 54px, #111 54px 72px)",
      }}
    >
      <Toolbar aria-label="Tools">
        <Tooltip>
          <TooltipTrigger render={<Toggle defaultPressed>Comment</Toggle>} />
          <TooltipContent>
            <kbd>⌥C</kbd>
          </TooltipContent>
        </Tooltip>
        <ToolbarSeparator />
        <ToolbarButton>Overview</ToolbarButton>
      </Toolbar>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <Button>Glass</Button>
        <Button variant="accent">Accent</Button>
        <Button variant="danger">Danger</Button>
        <Toggle>Toggle</Toggle>
      </div>
    </main>
  );
}
