import { expect, test } from "bun:test";
import { extended, family, tree, wayTo } from "./flows.ts";
import type { Feature, Step } from "./types.ts";

const press = (label: string): Step => ({ kind: "click", at: [`#${label}`], label });
const feature: Feature = { id: "a", title: "A", flows: [
  { name: "元", start: { open: "/a" }, steps: [press("1"), press("2")] },
  { name: "枝", start: { from: "元", after: 1 }, steps: [press("3")] },
  { name: "エラー", start: { from: "枝", after: 1 }, swap: { method: "GET", path: "/api", make: "error" }, steps: [press("4")] },
  { name: "輪", start: { from: "輪", after: 0 }, steps: [] },
] };

test("分けたフローは、元のフローの途中までをたどってから続く", () => {
  const way = wayTo(feature, "枝");
  expect(way?.open).toBe("/a");
  expect(way?.scenes.map(({ id, own }) => [id, own])).toEqual([["a/元#0", false], ["a/元#1", false], ["a/枝#1", true]]);
});
test("返事を替えたフローは、分けた所の画面を撮り直してから続く", () => {
  const way = wayTo(feature, "エラー");
  expect(way?.scenes.map(({ id }) => id)).toEqual(["a/元#0", "a/元#1", "a/エラー#0", "a/エラー#1"]);
  expect(way?.scenes[2]?.step?.label).toBe("3");
  expect(way?.instead).toBe("a/枝#1");
});
test("元が無いフローと、輪になったフローは流さない", () => {
  expect(wayTo(feature, "輪")).toBeNull();
  expect(wayTo({ ...feature, flows: feature.flows.slice(1) }, "枝")).toBeNull();
});
test("触って足した操作は、まだ無い操作と入れ替わる", () => {
  const todo: Step = { kind: "todo", at: [], label: "まだ" };
  const flow = { name: "x", start: { open: "/" }, steps: [press("1"), { ...todo, sees: [{ at: ["#ok"], label: "ok" }] }, todo] };
  expect(extended(flow, [press("2"), press("3")]).steps).toEqual([press("1"), press("2"), { ...press("3"), sees: [{ at: ["#ok"], label: "ok" }] }, todo]);
});
test("元を消すと、分けた物も全部入る", () => {
  expect(family(feature, "元")).toEqual(["元", "枝", "エラー"]);
  expect(tree(feature).map(({ flow, depth }) => [flow.name, depth])).toEqual([["元", 0], ["枝", 1], ["エラー", 2]]);
});
