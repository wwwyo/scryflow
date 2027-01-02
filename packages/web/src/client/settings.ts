import type { Frame, SizeName } from "./types.ts";

export const SIZES: Record<SizeName, Frame["size"]> = {
  phone: { w: 390, h: 780 },
  tablet: { w: 768, h: 1024 },
  desktop: { w: 1280, h: 800 },
};
