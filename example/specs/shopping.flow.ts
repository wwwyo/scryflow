import { sf } from "scryflow";
import text from "./shopping.md";

const add = sf
  .flow("思い出した物を足す", { note: "売り場で片手で使う" })
  .step("買う物の一覧が出る", {
    act: ({ app }) => app.open("/"),
    expect: {
      "まだ買っていない物が、開いてすぐ分かる": ({ screen }) =>
        screen.getByText("牛乳"),
    },
  })
  .step("足す画面が開く", {
    act: ({ screen }) => screen.getByRole("link", "足す").click(),
    expect: {
      "開いたら、名前の欄だけが出る": ({ screen }) => screen.getByLabel("名前"),
    },
    note: { name: "足し方", text: "思い出した時に、名前だけで足せる" },
  })
  .step("一覧に足した物が出る", {
    act: async ({ screen }) => {
      await screen.getByLabel("名前").fill("パン");
      await screen.getByRole("button", "保存").click();
    },
    expect: {
      足した物がすぐ一覧に出る: ({ screen }) =>
        sf.expect(screen.getByText("パン")).toBeVisible(),
    },
  });

const refuse = sf
  .flow("名前が無ければ断る", { from: add.at("足す画面が開く") })
  .step("理由が出る", {
    act: ({ screen }) => screen.getByRole("button", "保存").click(),
    expect: {
      "名前が無ければ、保存せずに理由を出す": ({ screen }) =>
        screen.getByRole("alert").filter({ hasText: "名前を入れてください" }),
    },
  });

const rest = sf
  .flow("残りだけを見る")
  .step("買った物が消える", {
    act: async ({ app, screen }) => {
      await app.open("/");
      await screen.getByLabel("買った物を隠す").check();

      await sf.expect(screen.getByRole("listitem")).toHaveCount(1);
    },
    expect: {
      "買った物を隠して、残りだけを見られる": ({ screen }) =>
        screen.getByLabel("買った物を隠す"),
    },
  })
  .todo("店の売り場の順に並ぶ", { expect: "売り場の順は、店ごとに覚える" });

export const shopping = sf.spec(text, { flows: [add, refuse, rest] });
