import { describe, expect, test } from "debug-mode/test";

describe("買い忘れを無くす", () => {
  describe("思い出した物を足す", () => {
    test("買う物の一覧が出る", async ({ app, screen }) => {
      await app.open("/");

      await expect(screen.getByText("牛乳"), "see").toBeVisible();
    });
    test("足す画面が開く", async ({ screen }) => {
      await screen.getByRole("link", "足す").click();

      await expect(screen.getByLabel("名前")).toBeVisible();
    });
    describe("名前が無ければ断る", () => {
      test("理由が出る", async ({ screen }) => {
        await screen.getByRole("button", "保存").click();

        await expect(screen.getByRole("alert"), "empty").toHaveText(
          "名前を入れてください",
        );
      });
    });
    test("一覧に足した物が出る", async ({ screen }) => {
      await screen.getByLabel("名前").fill("パン");
      await screen.getByRole("button", "保存").click();

      await expect(screen.getByText("パン"), "add").toBeVisible();
    });
  });

  describe("残りだけを見る", () => {
    test("買った物が消える", async ({ app, screen }) => {
      await app.open("/");
      await screen.getByLabel("買った物を隠す").check();

      await expect(screen.getByRole("listitem"), "hide").toHaveCount(1);
    });
    test.todo("店の売り場の順に並ぶ");
  });
});
