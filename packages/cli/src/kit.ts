import type { Pointed } from "./comments.ts";

export const SIZES = ["phone", "tablet", "desktop"] as const;
export const THEMES = ["light", "dark"] as const;
export type Size = (typeof SIZES)[number] | `${number}x${number}`;
export const frameOf = (size: string) => {
  const [, w, h] = /^(\d{2,4})x(\d{2,4})$/.exec(size) ?? [];
  return w && h ? { w: Number(w), h: Number(h) } : null;
};
export const isSize = (x: unknown): x is Size =>
  typeof x === "string" &&
  (SIZES.some((name) => name === x) || frameOf(x) !== null);
export interface Look {
  size: Size;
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
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Held {
  box: Box;
  why?: string;
}
export interface Kit {
  flows(): Promise<{ ref: string; file: string; screens: string[] }[]>;
  run(ref: string, look: Look): Promise<FlowResult>;
  hold(screen: string, look: Look): Promise<Held>;
  locate(element: Pick<Pointed, "at" | "locator">): Promise<Box | null>;
}
