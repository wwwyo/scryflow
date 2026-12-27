import { expect, test } from "bun:test";
import { markdown, needsOf } from "./markdown.ts";

test("名前を付けた項目だけが要件になり、名前は文に出ない", () => {
  const text = "何のためか\n\n- limit: 近い物を先に出す\n- ただの項目\n";
  expect([...needsOf(text)]).toEqual([["limit", "近い物を先に出す"]]);
  expect(markdown(text).join("")).toContain(
    '<li data-need="limit">近い物を先に出す</li><li>ただの項目</li>',
  );
});
test("HTML は字のまま出す", () => {
  expect(markdown("<img src=x onerror=alert(1)>").join("")).not.toContain(
    "<img",
  );
});
