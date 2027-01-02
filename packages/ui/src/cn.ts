import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** class を足し、同じ性質の Tailwind の class は後の方を残す */
export const cn = (...names: ClassValue[]) => twMerge(clsx(names));
