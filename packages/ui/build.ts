import { fileURLToPath } from "node:url";

const path = (name: string) => fileURLToPath(new URL(name, import.meta.url));

const made = Bun.spawnSync(
  ["tailwindcss", "-i", path("src/styles.css"), "-o", path("dist/styles.css")],
  { cwd: path("."), stdout: "inherit", stderr: "inherit" },
);
if (made.exitCode !== 0) throw new Error("tailwindcss failed");
const css = await Bun.file(path("dist/styles.css")).text();

function inShadow(css: string) {
  if (!css.includes("@property")) return css;
  const initial =
    /@layer properties\s*\{\s*@supports[^{]*\{\s*(\*, ::before, ::after, ::backdrop\s*\{[^}]*\})\s*\}\s*\}/.exec(
      css,
    )?.[1];
  if (!initial)
    throw new Error(
      "Tailwind no longer writes the @property fallback this build reads",
    );
  return `${css}\n@layer properties {\n${initial}\n}\n`;
}
await Bun.write(path("dist/shadow.css"), inShadow(css));
