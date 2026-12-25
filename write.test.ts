import { expect, test } from "bun:test";
import type { Plan } from "./src/types.ts";
import { added, begun } from "./write.ts";

const plan = (more: Partial<Plan>): Plan => ({ file: "a", feature: "機能", path: [], after: 0, name: null, screen: "画面", ...more });
const code = `import { describe, test } from "debug-mode/test";

describe("機能", () => {
  describe("元", () => {
    test("1", async ({ app }) => {
      await app.open("/");
    });
    test("2", async () => {});
  });
});
`;

test("分けたフローは、元の画面のすぐ下に入る", () => {
  const next = added(code, plan({ path: ["元"], after: 1, name: "枝" }));
  expect(next).toContain(`    });
    describe("枝", () => {
      test.todo("画面");
    });
    test("2"`);
  expect(added(next, plan({ path: ["元"], after: 1, name: "次の枝" }))).toContain(`    describe("次の枝", () => {
      test.todo("画面");
    });
    test("2"`);
  expect(added(next, plan({ path: ["元", "枝"], screen: "続き" }))).toContain(`      test.todo("画面");
      test.todo("続き");
`);
});
test("新しいフローは機能の終わりに、新しい機能は1つのファイルになる", () => {
  expect(added(code, plan({ name: "別" }))).toEndWith(`  });
  describe("別", () => {
    test.todo("画面");
  });
});
`);
  const first = begun(plan({ name: "初め" }));
  expect(first).toContain('  describe("初め", () => {\n    test.todo("画面");\n  });\n});');
  expect(added('describe("機能", () => {});', plan({ name: "初め" }))).toBe('describe("機能", () => {\n  describe("初め", () => {\n    test.todo("画面");\n  });\n});');
});
test("無くなったフローには足さない", () => { expect(() => added(code, plan({ path: ["無い"] }))).toThrow("「無い」"); });
