// example を本物のブラウザで開き、フローを流して、テストケースにコメントを書く。dist を使うので、先に build する。
import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { cp, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import { debugMode } from "debug-mode/vite";
import { createServer, type ViteDevServer } from "vite";

const repo = join(import.meta.dir, "..");
let [root, server, browser, page] = [] as unknown as [
  string,
  ViteDevServer,
  Browser,
  Page,
];

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "debug-mode-"));
  await cp(join(repo, "example"), root, {
    recursive: true,
    filter: (from) => !from.includes(".debug-mode"),
  });
  await symlink(join(repo, "node_modules"), join(root, "node_modules"));
  server = await createServer({
    root,
    configFile: false,
    logLevel: "error",
    server: { host: "127.0.0.1", port: 0 },
    plugins: [debugMode()],
  });
  await server.listen();
  browser = await chromium.launch(
    process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] }
      : { channel: "chrome" },
  );
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(10_000);
}, 30_000);
afterAll(async () => {
  await browser?.close();
  await server?.close();
  if (root) await rm(root, { recursive: true, force: true });
});

const press = (name: string) =>
  page.getByRole("button", { name, exact: true }).click();

test("フローを流し、テストケースにコメントを書ける", async () => {
  await page.goto(server.resolvedUrls?.local[0] ?? "");
  await press("Overview");
  await page.getByRole("radio", { name: "Tests" }).click();
  await page.getByRole("img", { name: "Passed" }).nth(2).waitFor();
  expect(await page.getByRole("img", { name: "Failed" }).count()).toBe(0);

  await press("Comment");
  await press("残りだけを見る");
  await page.getByRole("textbox", { name: "Comment" }).fill("売り場の順にして");
  await page.keyboard.press("Enter");
  await page.getByText("売り場の順にして").waitFor();
  const [note] = await Bun.file(join(root, ".debug-mode/comments.json")).json();
  expect(existsSync(join(root, ".debug-mode/.gitignore"))).toBe(true);
  expect(note).toMatchObject({
    text: "売り場の順にして",
    file: "tests/shopping.e2e.ts",
    screen: ["買い忘れを無くす", "残りだけを見る"],
  });
}, 60_000);
