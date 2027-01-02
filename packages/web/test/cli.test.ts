import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Comment } from "../src/client/types.ts";
import type { Reply } from "../../cli/src/comments.ts";
import { PATH, scryflowServer } from "../src/server/server.ts";

const CLI = join(import.meta.dir, "../dist/cli.js");
const project = () => mkdtemp(join(tmpdir(), "scryflow-"));

async function cli(root: string, ...args: string[]) {
  const run = Bun.spawn(["node", CLI, ...args, "--root", root], {
    // 渡さないと、test が決めた SCRYFLOW_HOME が届かない
    env: { ...process.env },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err, code] = await Promise.all([
    new Response(run.stdout).text(),
    new Response(run.stderr).text(),
    run.exited,
  ]);
  return { out, err, code };
}
const listed = async (root: string, ...args: string[]) =>
  JSON.parse((await cli(root, "comments", "--json", ...args)).out) as (Omit<
    Comment,
    "replies"
  > & {
    replies: (Reply & { attachments: { path: string }[] })[];
  })[];

async function write(root: string, id: string, text: string) {
  const answer = await scryflowServer(root)(
    new Request(`http://localhost:5173${PATH}/comment`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind: "put",
        comment: {
          id,
          createdAt: new Date().toISOString(),
          body: text,
          userId: "someone else",
          ref: "買い忘れを無くす/思い出した物を足す/一覧 %2F 足した物",
          file: "specs/shopping.flow.ts",
          elements: [],
          env: { url: "http://localhost:5173", size: "phone" },
        },
      }),
    }),
  );
  expect(answer.status).toBe(200);
}
const git = async (root: string, ...args: string[]) => {
  const run = Bun.spawn(
    ["git", "-c", "user.name=t", "-c", "user.email=t@example.com", ...args],
    { cwd: root, stdout: "ignore", stderr: "ignore" },
  );
  expect(await run.exited).toBe(0);
};

test("頁で書いたコメントを一覧に出し、返信と解決ができる", async () => {
  const root = await project();
  await write(root, "3f2a91c0-0000-4000-8000-000000000001", "数も出して");
  await write(root, "3f2b0000-0000-4000-8000-000000000002", "色を変えて");
  expect(existsSync(join(root, ".scryflow"))).toBe(false);

  const [first] = await listed(root);
  expect(first).toMatchObject({
    body: "数も出して",
    ref: "買い忘れを無くす/思い出した物を足す/一覧 %2F 足した物",
    env: { size: "phone" },
    attachments: [],
    resolved: false,
  });
  const shown = await cli(root, "comments");
  expect(shown.out).toContain("3f2a91c0  買い忘れを無くす/思い出した物を足す");

  const vague = await cli(root, "comments", "reply", "3f2", "どちら？");
  expect([vague.code, vague.err]).toEqual([
    1,
    expect.stringContaining("matches 2 comments"),
  ]);
  expect(
    (await cli(root, "comments", "reply", "3f2a", "出しました")).code,
  ).toBe(0);
  expect((await listed(root))[0]?.replies).toMatchObject([
    { by: "agent", body: "出しました" },
  ]);

  expect((await cli(root, "comments", "resolve", "3f2a")).code).toBe(0);
  expect((await listed(root)).map(({ body }) => body)).toEqual(["色を変えて"]);
  const { comments }: { comments: Comment[] } = await (
    await scryflowServer(root)(new Request(`http://localhost${PATH}/design`))
  ).json();
  expect(comments.map(({ resolved }) => resolved)).toEqual([true, false]);
});

test("無い id と足りない引数は、何も書かずに断る", async () => {
  const root = await project();
  await write(root, "3f2a91c0-0000-4000-8000-000000000001", "数も出して");
  expect((await cli(root, "comments", "resolve", "nope")).code).toBe(1);
  expect((await cli(root, "comments", "reply", "3f2a")).code).toBe(2);
  expect((await cli(root, "comments", "close", "3f2a")).code).toBe(2);
  expect((await cli(root, "constructor")).code).toBe(2);
  expect(await listed(root)).toMatchObject([{ resolved: false, replies: [] }]);
});

test("同時に返信しても、1つも失わない", async () => {
  const root = await project();
  await write(root, "3f2a91c0-0000-4000-8000-000000000001", "数も出して");
  const said = Array.from({ length: 12 }, (_, i) => `返信 ${i}`);
  await Promise.all(
    said.map((text) => cli(root, "comments", "reply", "3f2a", text)),
  );
  const [{ replies = [] } = {}] = await listed(root);
  expect(replies.map(({ body }) => body).sort()).toEqual(said.sort());
});

test("project の中に置いていた頃のコメントを、1回だけ取り込んで消す", async () => {
  const root = await project();
  await mkdir(join(root, ".scryflow"));
  await writeFile(join(root, ".scryflow/.gitignore"), "*\n");
  await writeFile(
    join(root, ".scryflow/comments.json"),
    JSON.stringify([
      {
        id: "a",
        made: "2026-12-30T00:00:00.000Z",
        text: "前の形",
        places: [],
        replies: [{ by: "agent", text: "直しました" }],
        done: true,
      },
      {
        id: "b",
        made: "2026-12-30T00:00:00.000Z",
        text: "もっと前の形",
        screen: ["機能", "フロー / 枝"],
        spot: { page: "/add", at: ["form > input"], label: "名前" },
        state: null,
        html: "<input>",
      },
    ]),
  );
  expect(await listed(root)).toMatchObject([
    {
      id: "b",
      body: "もっと前の形",
      ref: "機能/フロー %2F 枝",
      elements: [{ page: "/add", label: "名前" }],
    },
  ]);
  expect(existsSync(join(root, ".scryflow"))).toBe(false);
  await cli(root, "comments", "reply", "a", "開き直して");
  expect((await listed(root)).length).toBe(1);
});

test("同じ repo の worktree は同じコメントを見て、書いた branch と commit が付く", async () => {
  const root = await project();
  await git(root, "init", "-b", "main");
  await git(root, "commit", "--allow-empty", "-m", "first");
  await git(root, "config", "user.name", "yo");
  const other = `${root}-fix`;
  await git(root, "worktree", "add", "-b", "fix", other);

  await write(root, "3f2a91c0-0000-4000-8000-000000000001", "main で書いた");
  await write(other, "4a000000-0000-4000-8000-000000000002", "fix で書いた");
  const seen = await listed(other);
  expect(seen.map(({ body, env }) => [body, env?.branch])).toEqual([
    ["fix で書いた", "fix"],
    ["main で書いた", "main"],
  ]);
  expect(seen[0]?.env?.commit).toMatch(/^[0-9a-f]{7,}$/);
  // 頁が名乗った名前は使わず、git に名乗っている名前を入れる
  expect(seen[0]?.userId).toBe("yo");
  expect(
    (await listed(other, "--branch", "main")).map(({ body }) => body),
  ).toEqual(["main で書いた"]);
  expect((await listed(root)).length).toBe(2);
});

test("返信に file を添えると、中身は置き場に入り、頁から絵として読める", async () => {
  const root = await project();
  const id = "3f2a91c0-0000-4000-8000-000000000001";
  await write(root, id, "数も出して");
  const shot = join(root, "after.png");
  const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  await writeFile(shot, bytes);

  const missing = await cli(
    root,
    "comments",
    "reply",
    id,
    "絵です",
    "--attach",
    "none.png",
  );
  expect([missing.code, missing.err.trim()]).toEqual([1, "No file none.png"]);
  expect(
    (await cli(root, "comments", "reply", id, "絵です", "--attach", shot)).code,
  ).toBe(0);
  const [reply] = (await listed(root))[0]?.replies ?? [];
  const [kept] = reply?.attachments ?? [];
  expect(kept).toMatchObject({ name: "after.png", type: "image/png", size: 8 });
  expect(new Uint8Array(await readFile(kept?.path ?? ""))).toEqual(bytes);
  expect((await cli(root, "comments")).out).toContain(
    `+ after.png  ${kept?.path}`,
  );

  const ask = (query: string, init?: RequestInit) =>
    scryflowServer(root)(
      new Request(`http://localhost:5173${PATH}/attachment?${query}`, init),
    );
  const seen = await ask(`id=${kept?.id}&type=image/png`);
  expect(seen.headers.get("content-type")).toBe("image/png");
  expect(new Uint8Array(await seen.arrayBuffer())).toEqual(bytes);
  // 絵でない物は、頁として開かせない
  const page = await ask(`id=${kept?.id}&type=text/html`);
  expect(page.headers.get("content-disposition")).toBe("attachment");
  expect((await ask("id=../comments.ndjson&type=image/png")).status).toBe(404);

  const put = await ask("name=pasted.png", {
    method: "POST",
    headers: { "content-type": "image/png" },
    body: bytes,
  });
  expect(await put.json()).toMatchObject({
    name: "pasted.png",
    type: "image/png",
    size: 8,
  });
});

test("同じ repo の下の方の root にコメントがあれば、上で打った時に --root を教える", async () => {
  const root = await project();
  await git(root, "init", "-b", "main");
  const app = join(root, "apps/web");
  await mkdir(app, { recursive: true });
  await write(app, "3f2a91c0-0000-4000-8000-000000000001", "数も出して");

  const above = await cli(root, "comments");
  expect([above.code, above.err]).toEqual([
    1,
    expect.stringContaining("apps/web. Pass --root <dir>"),
  ]);
  expect((await listed(app)).map(({ body }) => body)).toEqual(["数も出して"]);
});

test("前の file を2回取り込んでも、コメントは増えない", async () => {
  const root = await project();
  const old = JSON.stringify([
    {
      id: "a",
      made: "2026-12-30T00:00:00.000Z",
      text: "前の形",
      places: [],
      replies: [{ by: "agent", text: "直しました" }],
    },
  ]);
  for (const _ of [1, 2]) {
    await mkdir(join(root, ".scryflow"));
    await writeFile(join(root, ".scryflow/comments.json"), old);
    const all = await listed(root);
    expect(all.map(({ replies }) => replies.length)).toEqual([1]);
  }
});
