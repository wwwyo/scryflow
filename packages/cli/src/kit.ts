export const SIZES = ["phone", "tablet", "desktop"] as const;
export const THEMES = ["light", "dark"] as const;
export interface Look {
  size: (typeof SIZES)[number];
  theme: (typeof THEMES)[number];
}
export interface ScreenResult {
  ref: string;
  status: "passed" | "failed" | "todo" | "skipped";
  why?: string;
}
export interface FlowResult {
  ref: string;
  file: string;
  status: "passed" | "failed";
  screens: ScreenResult[];
}
export interface Kit {
  flows(): Promise<{ ref: string; file: string; screens: string[] }[]>;
  run(ref: string, look: Look): Promise<FlowResult>;
}
