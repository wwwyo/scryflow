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
/** CLI が Chrome 越しに呼ぶ、頁の中の口。`window.scryflowKit` にある */
export interface Kit {
  flows(): Promise<{ ref: string; file: string; screens: string[] }[]>;
  run(ref: string, look: Look): Promise<FlowResult>;
}
