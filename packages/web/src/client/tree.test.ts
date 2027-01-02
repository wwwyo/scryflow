import { expect, test } from "bun:test";
import { branches } from "./branches.ts";

test("フォルダを先に、名前の順で並べる", () => {
  expect(branches(["specs/b.md", "specs/a.flow.ts", "specs/z/c.md"])).toEqual([
    {
      name: "specs",
      path: "specs/",
      inside: [
        {
          name: "z",
          path: "specs/z/",
          inside: [{ name: "c.md", path: "specs/z/c.md" }],
        },
        { name: "a.flow.ts", path: "specs/a.flow.ts" },
        { name: "b.md", path: "specs/b.md" },
      ],
    },
  ]);
});
