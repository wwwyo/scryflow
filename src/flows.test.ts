import { expect, test as it } from "bun:test";
import {
  collected,
  describe,
  file,
  placeOf,
  test,
  titlesTo,
  wayTo,
} from "./flows.ts";

const none = async () => {};
const read = (body: () => void) => {
  file("tests/a.e2e.ts", "1");
  describe("機能", body);
  return collected();
};

it("フローの中の describe は、すぐ上の画面から分かれる", () => {
  const features = read(() => {
    describe("元", () => {
      test("1", none);
      describe("枝", () => {
        test("3", none);
        describe("枝の枝", () => {
          test("4", none);
        });
      });
      test("2", none);
      describe("後の枝", () => {
        test.todo("5");
      });
    });
  });
  const ways = features[0]?.flows.map((flow) => [
    flow.name,
    wayTo(flow)
      .map(({ own, screen }) => `${screen.title}${own ? "" : "（元）"}`)
      .join(" "),
  ]);
  expect(ways).toEqual([
    ["元", "1 2"],
    ["枝", "1（元） 3"],
    ["枝の枝", "1（元） 3（元） 4"],
    ["後の枝", "1（元） 2（元） 5"],
  ]);
  const place = placeOf(features, "tests/a.e2e.ts/元/枝/枝の枝#0");
  expect(place && titlesTo(place)).toEqual(["機能", "元", "枝", "枝の枝", "4"]);
});
it("書く場所が違えば、直し方を言う", () => {
  expect(() =>
    read(() => {
      test("画面", none);
    }),
  ).toThrow("inside a flow");
  collected();
  expect(() =>
    read(() => {
      describe("元", () => {
        describe("枝", () => {});
      });
    }),
  ).toThrow("needs a test above it");
});
