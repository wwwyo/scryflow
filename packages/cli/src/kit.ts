import type { Pointed } from "./comments.ts";

export const SIZES = ["phone", "tablet", "desktop"] as const;
export const THEMES = ["light", "dark"] as const;
export interface Look {
  size: (typeof SIZES)[number];
  theme: (typeof THEMES)[number];
}
export interface ScreenResult {
  ref: string;
  /** skipped は、前の画面で止まって流れなかった画面 */
  status: "passed" | "failed" | "todo" | "skipped";
  why?: string;
}
export interface FlowResult {
  ref: string;
  file: string;
  status: "passed" | "failed";
  screens: ScreenResult[];
}
/** 頁の左上からの場所。CSS の px */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Held {
  /** 止めた画面が頁のどこにあるか */
  box: Box;
  /** その画面が落ちた理由。落ちても、見えるので撮る */
  why?: string;
}
/** CLI が Chrome 越しに呼ぶ、頁の中の口。`window.scryflowKit` にある */
export interface Kit {
  flows(): Promise<{ ref: string; file: string; screens: string[] }[]>;
  run(ref: string, look: Look): Promise<FlowResult>;
  /** その画面まで流し、開いたままにする。前に止めた画面は閉じる */
  hold(screen: string, look: Look): Promise<Held>;
  /** 止めた画面の中の要素。見える所まで動かす。無ければ null */
  locate(element: Pick<Pointed, "at" | "locator">): Promise<Box | null>;
}
