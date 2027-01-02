import { expect, test } from "bun:test";
import type * as Api from "../../types/index.d.ts";
import {
  featuresOf,
  flow,
  inTree,
  paperOf,
  placeOf,
  shown,
  spec,
  specOf,
  titlesTo,
  wayTo,
} from "./flows.ts";

const act = async () => {};
const element = () => undefined as never;
const text = { path: "specs/a.md", text: "# 機能\n\n何のためか" };
const more = { path: "specs/more.md", text: "# 細かい決め事\n\n長い文" };
const source = (made: Record<string, unknown>, name = "a") => ({
  path: `specs/${name}.flow.ts`,
  of: name,
  made,
});
const feature = (...flows: Api.Flow<string>[]) =>
  featuresOf([source({ a: spec(text, { flows }) })])[0];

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
test("expect と note は、いくつでも書け、expect から順に step に付く", () => {
  const made = feature(
    flow("元")
      .step("1", { act, expect: { a: element, b: element } })
      .step("2", { act, note: ["c", more], expect: { a: element } })
      .todo("3", { expect: "d" }),
  );
  expect(
    made?.flows[0]?.screens.map(({ notes }) =>
      notes.map((x) => [x.must, x.text, x.path ?? Boolean(x.check)]),
    ),
  ).toEqual([
    [
      [true, "a", true],
      [true, "b", true],
    ],
    [
      [true, "a", true],
      [false, "c", false],
      [false, "# 細かい決め事\n\n長い文", "specs/more.md"],
    ],
    [[true, "d", false]],
  ]);
});
test("広げた note の名前は、付けた名前、ファイル名、書いた所の名前の順で選ぶ", () => {
  const made = feature(
    flow("元", { note: ["a", { name: "足し方", text: "長い話" }, more] }),
  );
  expect(made && specOf(made)).toEqual({
    name: "a.md",
    title: "機能",
    text: "\n\n何のためか",
    path: "specs/a.md",
  });
  expect(made?.flows[0]?.notes.map((x) => paperOf(x, "元"))).toEqual([
    { name: "元", text: "a" },
    { name: "足し方", text: "長い話" },
    {
      name: "more.md",
      title: "細かい決め事",
      text: "\n\n長い文",
      path: "specs/more.md",
    },
  ]);
});
test("分けたフローは、元のすぐ下に並べる", () => {
  const base = flow("元").step("1", { act }).step("2", { act });
  const early = flow("前の枝", { from: base.at("1") }).todo("3");
  const late = flow("後の枝", { from: base.at("2") }).todo("4");
  const made = feature(flow("別").todo("0"), early, base, late);
  expect(inTree(made?.flows ?? []).map(({ name }) => name)).toEqual([
    "別",
    "元",
    "後の枝",
    "前の枝",
  ]);
});
test("1つのファイルに sf.spec を何個も書け、文だけでも書ける", () => {
  const made = featuresOf([
    source({
      a: spec("足す", { flows: [flow("元").step("1", { act })] }),
      b: spec(
        { name: "消す", text: "間違えた時のため" },
        {
          flows: [flow("元").step("1", { act })],
        },
      ),
    }),
  ]);
  expect(
    made.map(({ title, text, flows }) => [title, text, flows[0]?.id]),
  ).toEqual([
    ["足す", "", "specs/a.flow.ts/足す/元"],
    ["消す", "間違えた時のため", "specs/a.flow.ts/消す/元"],
  ]);
  const twice = spec("足す", { flows: [] });
  expect(() =>
    featuresOf([source({ twice, b: spec("足す", { flows: [] }) })]),
  ).toThrow("two sf.spec are named “足す”");
});
test("別のファイルの flow は、書いてあるファイルの物になる", () => {
  const failure = flow("失敗した時").step("1", { act });
  const base = flow("元").step("1", { act });
  const [made] = featuresOf([
    source({ failure }, "a-failure"),
    source({ a: spec(text, { flows: [base, failure] }) }),
  ]);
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
  const [made] = featuresOf([source({ a: spec(text, { flows: [] }) })]);
  expect([made?.title, made?.flows.length]).toEqual(["機能", 1]);
});
test("書き方が違えば、どこをどう直すかを言う", () => {
  const base = flow("元").step("1", { act }).step("2", { act });
  const branch = flow("枝", { from: base.at("1") }).todo("3");
  // @ts-expect-error 無い step は型でも止まる
  expect(() => base.at("9")).toThrow("no step “9”. It has “1”, “2”");
  expect(() => base.todo("1")).toThrow("two steps named “1”");
  expect(() => featuresOf([source({})])).toThrow("export an sf.spec");
  expect(() => featuresOf([source({ base })])).toThrow(
    "a.flow.ts: add flow “元” to flows",
  );
  expect(() => feature(branch)).toThrow("add flow “元” to flows of sf.spec");
  expect(() => feature(base, flow("元"))).toThrow("two flows are named “元”");
});

test("始めにするフローが替わったら、続きのフローも替わった物になる", () => {
  const base = flow("元").step("1", { act });
  const branch = flow("枝", { from: base.at("1") }).step("2", { act });
  const of = ["old", "new"].map((version) =>
    featuresOf([
      { ...source({ base }, "base"), of: version },
      source({ a: spec(text, { flows: [base, branch] }) }),
    ])[0]?.flows.map((x) => x.of),
  );
  expect(of).toEqual([
    ["old", "old+a"],
    ["new", "new+a"],
  ]);
});
test("同じ flow を2つのファイルから出したら、場所を伝えて止める", () => {
  const base = flow("元").step("1", { act });
  const sheet = spec(text, { flows: [base] });
  expect(() =>
    featuresOf([source({ base }, "a"), source({ base, sheet }, "b")]),
  ).toThrow("specs/a.flow.ts and specs/b.flow.ts");
});
test("Tests では、終わりの todo だけを外す。間の todo は、後ろが流せない理由になる", () => {
  const made = feature(
    flow("間にある").step("1", { act }).todo("2").step("3", { act }),
    flow("終わりにある").step("1", { act }).todo("2"),
    flow("まだ無い").todo("1"),
  );
  const [tests] = shown(made ? [made] : [], "tests");
  expect(
    tests?.flows.map(({ name, screens }) => [name, screens.length]),
  ).toEqual([
    ["間にある", 3],
    ["終わりにある", 1],
  ]);
});
test("作った画面へ分けるフローは、todo だけでも Tests に残る", () => {
  const base = flow("元").todo("1").todo("2");
  const branch = flow("枝", { from: base.at("1") }).step("3", { act });
  const made = feature(base, branch);
  const [tests] = shown(made ? [made] : [], "tests");
  expect(
    inTree(tests?.flows ?? []).map(({ name, screens }) => [
      name,
      screens.length,
    ]),
  ).toEqual([
    ["元", 1],
    ["枝", 1],
  ]);
});
test("名前に / があっても、別のフローと id が重ならない", () => {
  const made = featuresOf([
    source({
      a: spec("A", { flows: [flow("B/C").step("1", { act })] }),
      b: spec("A/B", { flows: [flow("C").step("1", { act })] }),
    }),
  ]);
  const ids = made.flatMap(({ flows }) => flows.map(({ id }) => id));
  expect(new Set(ids).size).toBe(2);
});
