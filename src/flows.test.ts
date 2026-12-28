import { expect, test } from "bun:test";
import type * as Api from "../types/index.d.ts";
import {
  featuresOf,
  flow,
  pagesOf,
  placeOf,
  spec,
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
test("spec は、文・要素・Markdown をいくつでも書け、書いた順に step に付く", () => {
  const made = feature(
    flow("元")
      .step("1", { act, spec: { a: element, b: element } })
      .step("2", { act, spec: ["c", { a: element }, more] })
      .todo("3", { spec: "d" }),
  );
  expect(
    made?.flows[0]?.screens.map(({ needs }) =>
      needs.map((x) => [x.text, x.path ?? Boolean(x.element)]),
    ),
  ).toEqual([
    [
      ["a", true],
      ["b", true],
    ],
    [
      ["c", false],
      ["a", true],
      ["# 細かい決め事\n\n長い文", "specs/more.md"],
    ],
    [["d", false]],
  ]);
});
test("フローの紙に、画面の要件は混ぜない。画面を開いている間は先に出す", () => {
  const made = feature(
    flow("元", {
      spec: ["a", { name: "足し方", text: "長い話" }, "b", more],
    }).step("1", {
      act,
      spec: { c: element },
    }),
  );
  const [first] = made?.flows ?? [];
  if (!made || !first) throw new Error("no flow");
  const about = {
    name: "a.md",
    title: "機能",
    text: "\n\n何のためか",
    path: "specs/a.md",
  };
  const own = [
    { name: "元", text: "- a\n- b" },
    { name: "足し方", text: "長い話" },
    {
      name: "more.md",
      title: "細かい決め事",
      text: "\n\n長い文",
      path: "specs/more.md",
    },
  ];
  expect(pagesOf(made, first)).toEqual([about, ...own]);
  expect(pagesOf(made, first, first.screens[0])).toEqual([
    { name: "1", text: "- c" },
    ...own,
    about,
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
  const [of] = ["old", "new"].map((version) =>
    featuresOf([
      { ...source({ base }, "base"), of: version },
      source({ a: spec(text, { flows: [base, branch] }) }),
    ])[0]?.flows.map((x) => x.of),
  );
  expect(of).toEqual(["old", "old+a"]);
});
test("同じ flow を2つのファイルから出したら、場所を伝えて止める", () => {
  const base = flow("元").step("1", { act });
  const sheet = spec(text, { flows: [base] });
  expect(() =>
    featuresOf([source({ base }, "a"), source({ base, sheet }, "b")]),
  ).toThrow("specs/a.flow.ts and specs/b.flow.ts");
});
