import { mkdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const path = (name: string) => fileURLToPath(new URL(name, import.meta.url));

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

export async function styles(sources: string[] = []) {
  const id = Bun.hash(sources.join("\n")).toString(36);
  const [entry, out] = [`dist/.${id}.in.css`, `dist/.${id}.out.css`].map(path);
  await mkdir(path("dist"), { recursive: true });
  await Bun.write(
    entry,
    [
      '@import "../src/styles.css";',
      ...sources.map((dir) => `@source ${JSON.stringify(dir)};`),
    ].join("\n"),
  );
  const made = Bun.spawnSync(
    [path("node_modules/.bin/tailwindcss"), "-i", entry, "-o", out],
    {
      cwd: path("."),
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  if (made.exitCode !== 0) throw new Error("tailwindcss failed");
  const page = await Bun.file(out).text();
  await Promise.all([rm(entry), rm(out)]);
  return { page, shadow: inShadow(page) };
}
