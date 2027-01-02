import { expect, test } from "bun:test";
import { changeOf, fold, type Change, type Reply } from "./comments.ts";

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
