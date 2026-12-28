import { expect, test } from "bun:test";
import type * as Api from "../types/index.d.ts";
import {
  featuresOf,
  flow,
  placeOf,
  spec,
  specOf,
  titlesTo,
  wayTo,
} from "./flows.ts";

const act = async () => {};
const element = () => undefined as never;
const text = { path: "specs/a.md", text: "# 機能\n\n何のためか" };
const source = (made: Record<string, unknown>, name = "a") => ({
  path: `specs/${name}.flow.ts`,
  of: name,
  made,
});
const feature = (...flows: Api.Flow<string>[]) =>
  featuresOf([source({ a: spec(text, { flows }) })], [text])[0];

test("from の step の続きから始まり、その名前を元の後に付ける", () => {
  const base = flow("元").step("1", { act }).step("2", { act });
  const branch = flow("枝", { from: base.at("1") }).step("3", { act });
  const leaf = flow("枝の枝", { from: branch.at("3") }).step("4", { act });
  const later = flow("後の枝", { from: base.at("2") }).todo("5");
  const made = feature(base, branch, leaf, later);
  const ways = made?.flows.map((x) => [
    x.name,
    wayTo(x)
      .map(({ own, screen }) => `${screen.title}${own ? "" : "（元）"}`)
      .join(" "),
  ]);
  expect(ways).toEqual([
    ["元", "1 2"],
    ["枝", "1（元） 3"],
    ["枝の枝", "1（元） 3（元） 4"],
    ["後の枝", "1（元） 2（元） 5"],
  ]);
  const place = made && placeOf([made], "specs/a.flow.ts/元/枝/枝の枝#0");
  expect(place && titlesTo(place)).toEqual(["機能", "元", "枝", "枝の枝", "4"]);
});
test("要素の要件は、書いた順に step に付く", () => {
  const made = feature(
    flow("元")
      .step("1", { act, spec: { a: element, b: element } })
      .step("2", { act, spec: { a: element } }),
  );
  expect(
    made?.flows[0]?.screens.map(({ needs }) => needs.map((x) => x.text)),
  ).toEqual([["a", "b"], ["a"]]);
});
test("紙に出すのは Markdown だけで、step の要件は混ぜない", () => {
  const made = feature(flow("元").step("1", { act, spec: { a: element } }));
  expect(made && specOf(made)).toEqual({
    file: "a.md",
    title: "機能",
    text: "\n\n何のためか",
  });
});
test("別のファイルの flow は、書いてあるファイルの物になる", () => {
  const failure = flow("失敗した時").step("1", { act });
  const base = flow("元").step("1", { act });
  const [made] = featuresOf(
    [
      source({ failure }, "a-failure"),
      source({ a: spec(text, { flows: [base, failure] }) }),
    ],
    [text],
  );
  expect(made?.flows.map(({ name, file, of }) => [name, file, of])).toEqual([
    ["元", "specs/a.flow.ts", "a"],
    ["失敗した時", "specs/a-failure.flow.ts", "a-failure"],
  ]);
});
test("途中の flow から、互いに影響しない flow を作れる", () => {
  const start = flow("元").step("1", { act });
  const steps = [start.step("2", { act }), start.step("3", { act })].map((x) =>
    feature(x)?.flows[0]?.screens.map(({ title }) => title),
  );
  expect(steps).toEqual([
    ["1", "2"],
    ["1", "3"],
  ]);
});
test("要件だけの機能も出る", () => {
  const features = featuresOf(
    [],
    [{ path: "specs/b.md", text: "# 先に書いた要件" }],
  );
  expect(features.map(({ title, flows }) => [title, flows.length])).toEqual([
    ["先に書いた要件", 1],
  ]);
});
test("書き方が違えば、どこをどう直すかを言う", () => {
  const base = flow("元").step("1", { act }).step("2", { act });
  const branch = flow("枝", { from: base.at("1") }).todo("3");
  // @ts-expect-error 無い step は型でも止まる
  expect(() => base.at("9")).toThrow("no step “9”. It has “1”, “2”");
  expect(() => base.todo("1")).toThrow("two steps named “1”");
  expect(() => featuresOf([source({})], [])).toThrow("export an sf.spec");
  expect(() => featuresOf([source({ base })], [])).toThrow(
    "a.flow.ts: add flow “元” to flows",
  );
  expect(() => feature(branch)).toThrow("add flow “元” to flows of sf.spec");
  expect(() => feature(base, flow("元"))).toThrow("two flows are named “元”");
});

test("始めにするフローが替わったら、続きのフローも替わった物になる", () => {
  const base = flow("元").step("1", { act });
  const branch = flow("枝", { from: base.at("1") }).step("2", { act });
  const [of] = ["old", "new"].map((version) =>
    featuresOf(
      [
        { ...source({ base }, "base"), of: version },
        source({ a: spec(text, { flows: [base, branch] }) }),
      ],
      [text],
    )[0]?.flows.map((x) => x.of),
  );
  expect(of).toEqual(["old", "old+a"]);
});
test("同じ flow を2つのファイルから出したら、場所を伝えて止める", () => {
  const base = flow("元").step("1", { act });
  const sheet = spec(text, { flows: [base] });
  expect(() =>
    featuresOf([source({ base }, "a"), source({ base, sheet }, "b")], [text]),
  ).toThrow("specs/a.flow.ts and specs/b.flow.ts");
});
test("spec の文は、Markdown の書式が付いていても紙の文と同じになる", () => {
  const made = feature(
    flow("元").step("1", { act, spec: { "**合計**が `0` でない": element } }),
  );
  expect(made?.flows[0]?.screens[0]?.needs[0]?.text).toBe("合計が 0 でない");
});
