import { expect, test } from "bun:test";
import { appendFileSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import {
  changeOf,
  fold,
  openStore,
  type Change,
  type Reply,
} from "./comments.ts";

const put = (id: string): Change => ({
  kind: "put",
  comment: {
    id,
    createdAt: "2027-01-02T00:00:00.000Z",
    body: id,
    attachments: [],
    elements: [],
  },
});
const reply = (id: string, by: Reply["by"], own = `${id}-${by}`): Change => ({
  kind: "reply",
  id,
  reply: {
    id: own,
    by,
    createdAt: "2027-01-02T00:00:00.000Z",
    body: by,
    attachments: [],
  },
});
const resolve = (id: string, resolved = true): Change => ({
  kind: "resolve",
  id,
  resolved,
});

test("人の返信は解決済みから戻し、agent の返信は戻さない", () => {
  const [agent] = fold([put("a"), resolve("a"), reply("a", "agent")]);
  expect(agent).toMatchObject({ resolved: true, replies: [{ by: "agent" }] });
  const [person] = fold([put("a"), resolve("a"), reply("a", "person")]);
  expect(person).toMatchObject({
    resolved: false,
    replies: [{ by: "person" }],
  });
});

test("同じ変更が2回届いても、コメントも返信も1つのまま", () => {
  const changes = [put("a"), reply("a", "agent"), resolve("a")];
  expect(fold([...changes, ...changes])).toEqual(fold(changes));
});

test("消したコメントへの返信と解決は捨てる", () => {
  const left = fold([
    put("a"),
    put("b"),
    { kind: "gone", id: "a" },
    reply("a", "agent"),
    resolve("a"),
  ]);
  expect(left.map(({ id }) => id)).toEqual(["b"]);
});

test("形の違う物は Change として読まない", () => {
  expect(changeOf(put("a"))).toEqual(put("a"));
  for (const wrong of [
    null,
    [],
    { kind: "put", comment: { id: "a", body: "no date", elements: [] } },
    {
      kind: "put",
      comment: { id: "a", createdAt: "x", body: "x", elements: [{}] },
    },
    {
      kind: "reply",
      id: "a",
      reply: { id: "r", by: "robot", body: "x", createdAt: "x" },
    },
    {
      kind: "reply",
      id: "a",
      reply: {
        id: "r",
        by: "agent",
        body: "x",
        createdAt: "x",
        attachments: [{ id: "../a", name: "a", type: "image/png", size: 1 }],
      },
    },
    { kind: "resolve", id: "a" },
    { kind: "edit", id: "a" },
    { id: "a", done: true },
  ])
    expect(changeOf(wrong)).toBeNull();
});

test("途中で切れた行の後に足した変更も読める", async () => {
  const root = mkdtempSync(join(tmpdir(), "scryflow-"));
  const store = openStore(root);
  await store.apply(put("a"));
  const home = process.env.SCRYFLOW_HOME ?? "";
  const [folder] = readdirSync(home).filter((x) =>
    x.startsWith(basename(root)),
  );
  appendFileSync(join(home, folder ?? "", "comments.ndjson"), '{"kind":"pu');
  await store.apply(put("b"));
  expect((await store.list()).map(({ id }) => id)).toEqual(["a", "b"]);
});
