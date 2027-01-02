import { expect, spyOn, test } from "bun:test";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import type { Design } from "../client/types.ts";
import { PATH, scryflowServer, type ServerOptions } from "./server.ts";

const post = (root: string, body: string) =>
  scryflowServer(root)(
    new Request(`http://localhost${PATH}/comment`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    }),
  );

test("JSON でない comment は、理由を決まった文で返す", async () => {
  const answer = await post(await mkdtemp(join(tmpdir(), "scryflow-")), "{");
  expect([answer.status, await answer.text()]).toEqual([400, "Send JSON"]);
});

test("comment を残せなかった理由は log に出し、返事には手元の path を入れない", async () => {
  const home = process.env.SCRYFLOW_HOME;
  const blocked = join(await mkdtemp(join(tmpdir(), "scryflow-")), "file");
  await writeFile(blocked, "");
  process.env.SCRYFLOW_HOME = blocked;
  const log = spyOn(console, "error").mockImplementation(() => {});
  // 前の file が残っていても、server を作る所では落ちない
  const root = await mkdtemp(join(tmpdir(), "scryflow-"));
  await mkdir(join(root, ".scryflow"));
  await writeFile(
    join(root, ".scryflow/comments.json"),
    JSON.stringify([{ id: "a", made: "x", text: "前の形", places: [] }]),
  );
  try {
    const answer = await post(root, JSON.stringify({ kind: "gone", id: "a" }));
    expect(answer.status).toBe(500);
    expect(await answer.text()).not.toContain(blocked);
    expect(String(log.mock.calls[0]?.[1])).toContain(blocked);
    // 置き場が読めなくても、フローの一覧は返す
    const design = await scryflowServer(root)(
      new Request(`http://localhost${PATH}/design`),
    );
    expect([design.status, (await design.json()).comments]).toEqual([200, []]);
  } finally {
    process.env.SCRYFLOW_HOME = home;
    log.mockRestore();
  }
});

test("形の違う comment の変更は、置き場に足さずに断る", async () => {
  const answer = await post(
    await mkdtemp(join(tmpdir(), "scryflow-")),
    JSON.stringify({ id: "a", text: "hello" }),
  );
  expect([answer.status, await answer.text()]).toEqual([
    400,
    "Not a change to a comment",
  ]);
});

async function flows(
  paths: string[],
  options?: ServerOptions,
  from = (root: string) => root,
) {
  const root = await mkdtemp(join(tmpdir(), "scryflow-"));
  for (const path of paths) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), `export const at = "read ${path}";`);
  }
  const answer = scryflowServer(from(root), options);
  const ask = (what: string) =>
    answer(new Request(`http://localhost${PATH}/${what}`));
  const { files }: Design = await (await ask("design")).json();
  const code = await (await ask("specs.js")).text();
  expect(paths.filter((path) => code.includes(`read ${path}`)).sort()).toEqual(
    files,
  );
  return files;
}
const PLACED = [
  "a.flow.ts",
  "src/cart/cart.flow.ts",
  "flows/b.scry.ts",
  "flows/deep/c.scry.ts",
  "d.spec.ts",
  "node_modules/x/e.flow.ts",
  "dist/f.flow.ts",
  ".cache/g.flow.ts",
];

test("include が無ければ、どこに置いた `*.flow.ts` も拾い、node_modules と dist と `.` で始まるフォルダは見ない", async () => {
  expect(await flows(PLACED)).toEqual(["a.flow.ts", "src/cart/cart.flow.ts"]);
});

test("include を渡すと、その glob に合うファイルだけを拾う", async () => {
  expect(await flows(PLACED, { include: "flows/*.scry.ts" })).toEqual([
    "flows/b.scry.ts",
  ]);
  expect(
    await flows(PLACED, { include: ["flows/**/*.scry.ts", "*.spec.ts"] }),
  ).toEqual(["d.spec.ts", "flows/b.scry.ts", "flows/deep/c.scry.ts"]);
  expect(await flows(PLACED, { include: "**/*.flow.ts" })).toEqual([
    "a.flow.ts",
    "src/cart/cart.flow.ts",
  ]);
  expect(await flows(PLACED, { include: [] })).toEqual([]);
});

test("root が相対 path でも、同じファイルを拾う", async () => {
  const fromHere = (root: string) => relative(process.cwd(), root);
  expect(await flows(PLACED, undefined, fromHere)).toEqual([
    "a.flow.ts",
    "src/cart/cart.flow.ts",
  ]);
  expect(await flows(PLACED, { include: "flows/*.scry.ts" }, fromHere)).toEqual(
    ["flows/b.scry.ts"],
  );
});

test("CLI の頁だけは address bar から開け、ほかのサイトからは開けない", async () => {
  const serve = scryflowServer(await mkdtemp(join(tmpdir(), "scryflow-")));
  const from = (path: string, site: string) =>
    serve(
      new Request(`http://localhost${PATH}${path}`, {
        headers: { "sec-fetch-site": site },
      }),
    );
  const page = await from("/cli", "none");
  expect(page.status).toBe(200);
  expect(await page.text()).toContain(`<script src="${PATH}/script.js">`);
  expect((await from("/cli", "cross-site")).status).toBe(403);
  expect((await from("/design", "none")).status).toBe(403);
});
