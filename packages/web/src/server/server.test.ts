import { expect, spyOn, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PATH, scryflowServer } from "./server.ts";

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
  const root = await mkdtemp(join(tmpdir(), "scryflow-"));
  await writeFile(join(root, ".scryflow"), "");
  const log = spyOn(console, "error").mockImplementation(() => {});
  const answer = await post(root, JSON.stringify({ id: "a", text: "hello" }));
  expect(answer.status).toBe(500);
  expect(await answer.text()).not.toContain(root);
  expect(String(log.mock.calls[0]?.[1])).toContain(root);
  log.mockRestore();
});
