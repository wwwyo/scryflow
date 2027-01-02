// 配る物を dist に作る。画面側は依存ごと1つの script にまとめるので、入れる側に増える依存は vite だけになる。
import { existsSync, realpathSync } from "node:fs";
import { chmod, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { script } from "./src/bundle/script.ts";

const path = (name: string) => fileURLToPath(new URL(name, import.meta.url));

/** script に入る package と、その license */
async function notice(name: string) {
  // 部品の package だけが使う物は、そちらの node_modules にある。依存の依存（scheduler、tailwindcss など）は、使う package の隣にある
  const homes = ["node_modules", "../ui/node_modules"].map(path);
  const beside = homes.flatMap((home) =>
    ["react-dom", "@tailwindcss/cli"]
      .filter((user) => existsSync(join(home, user)))
      .map((user) =>
        join(
          realpathSync(join(home, user)),
          user.startsWith("@") ? "../.." : "..",
        ),
      ),
  );
  const root = [...homes, ...beside]
    .map((home) => join(home, name))
    .find((at) => existsSync(`${at}/package.json`));
  if (!root) throw new Error(`${name} is not installed`);
  const { version, license } = await Bun.file(`${root}/package.json`).json();
  const [file] = await Array.fromAsync(new Bun.Glob("LICENSE*").scan(root));
  return `## ${name} ${version} (${license})\n\n${file ? (await Bun.file(`${root}/${file}`).text()).trim() : ""}\n`;
}
const bundled = [
  "@liqui-design/glass",
  "@phosphor-icons/core",
  "@ui-sdk/core",
  "@ui-sdk/react",
  "@ui-sdk/web",
  "clsx",
  "dom-accessibility-api",
  "lit",
  "react",
  "react-dom",
  "rrweb-snapshot",
  "scheduler",
  "tailwind-merge",
  "tailwindcss",
];

// 部品の CSS を先に作る。画面は @scryflow/ui/shadow.css を文字として取り込む
const ui = Bun.spawnSync(["bun", "run", "build"], {
  cwd: path("../ui"),
  stdout: "inherit",
  stderr: "inherit",
});
if (ui.exitCode !== 0) throw new Error("@scryflow/ui failed to build");

const screen = await script(path("src/client/main.ts"), true);
await rm(path("dist"), { recursive: true, force: true });
const { success, logs } = await Bun.build({
  entrypoints: [path("src/server/server.ts"), path("src/adapters/vite.ts")],
  outdir: path("dist"),
  naming: { entry: "[name].[ext]" },
  target: "node",
  packages: "external",
  splitting: true,
});
if (!success) throw new AggregateError(logs);
const cli = await Bun.build({
  entrypoints: [path("../cli/src/main.ts")],
  outdir: path("dist"),
  naming: { entry: "cli.js" },
  target: "node",
  banner: "#!/usr/bin/env node",
});
if (!cli.success) throw new AggregateError(cli.logs);
await chmod(path("dist/cli.js"), 0o755);
await Bun.write(path("dist/script.js"), screen.code);
await Bun.write(
  path("dist/THIRD-PARTY-NOTICES.md"),
  (await Promise.all(bundled.map(notice))).join("\n"),
);
