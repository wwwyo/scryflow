import { fileURLToPath } from "node:url";
import { styles } from "./css.ts";

const path = (name: string) => fileURLToPath(new URL(name, import.meta.url));

const { page } = await styles();
await Bun.write(path("dist/styles.css"), page);
