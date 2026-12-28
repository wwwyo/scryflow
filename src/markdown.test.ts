import { expect, test } from "bun:test";
import { markdown } from "./markdown.ts";

test("HTML は字のまま出す", () => {
  expect(markdown("<img src=x onerror=alert(1)>").join("")).not.toContain(
    "<img",
  );
});
