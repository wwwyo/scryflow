// 部品の CSS を dist に作る。styles.css は頁にそのまま入れる物、shadow.css は shadow root の中に入れる物。
import { fileURLToPath } from "node:url";

const path = (name: string) => fileURLToPath(new URL(name, import.meta.url));

const made = Bun.spawnSync(
  ["tailwindcss", "-i", path("src/styles.css"), "-o", path("dist/styles.css")],
  { cwd: path("."), stdout: "inherit", stderr: "inherit" },
);
if (made.exitCode !== 0) throw new Error("tailwindcss failed");
const css = await Bun.file(path("dist/styles.css")).text();

/**
 * shadow root の中の @property は効かない。Tailwind は @property の無い browser 向けに同じ初期値を
 * @supports の中へ書くので、それを条件無しで足す。足さないと shadow や scale が丸ごと無効になる
 */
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
