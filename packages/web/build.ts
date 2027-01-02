// 配る物を dist に作る。画面側は依存ごと1つの script にまとめるので、入れる側に増える依存は vite だけになる。
import { chmod, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { script } from "./src/bundle/script.ts";

const path = (name: string) => fileURLToPath(new URL(name, import.meta.url));

/** script に入る package と、その license */
async function notice(name: string) {
  const root = path(`node_modules/${name}`);
  const { version, license } = await Bun.file(`${root}/package.json`).json();
  const [file] = await Array.fromAsync(new Bun.Glob("LICENSE*").scan(root));
  return `## ${name} ${version} (${license})\n\n${file ? (await Bun.file(`${root}/${file}`).text()).trim() : ""}\n`;
}
const bundled = [
  "@phosphor-icons/core",
  "@ui-sdk/core",
  "@ui-sdk/web",
  "dom-accessibility-api",
  "lit",
  "rrweb-snapshot",
];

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
