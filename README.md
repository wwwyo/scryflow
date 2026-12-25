# debug-mode（試作）

動いているアプリの中で、機能とユーザーフローを俯瞰できる。フローは E2E テストの形で書き、俯瞰がそのまま流して、1つの `test` を1枚の画面にする。`vite` と `vite preview` でだけ動き、build した物には入らない。

```ts
// vite.config.ts
import { debugMode } from "debug-mode/vite";
export default defineConfig({ plugins: [debugMode()] });
```

| 操作 | キー |
| --- | --- |
| 俯瞰と本物の画面の行き来 | Alt+V |
| コメント（押す・ドラッグで囲む・⇧ で足す） | Alt+C |
| フローの一覧 | Alt+R |
| 図の拡大・縮小・全体（俯瞰の間） | + − 0 |

## フロー

`tests/<機能>.e2e.ts` に書き、commit する。

```ts
import { describe, expect, test } from "debug-mode/test";

describe("Cloudflare 利用状況", () => {            // 機能
  describe("請求の見込みを見る", () => {            // フロー
    test("月末の請求見込みが出る", async ({ app, screen }) => { // 画面
      await app.open("/cf-usage");
      await expect(screen.getByText("月末の請求見込み")).toBeVisible();
    });
    describe("増えている項目を見分ける", () => {    // すぐ上の画面から分かれたフロー
      test("KV の推移に替わる", async ({ screen }) => {
        await screen.getByRole("button", "KV 読み取り").click();
      });
    });
    test.todo("CSV で持ち帰れる");                  // まだ無い画面
  });
});
```

- 名前と引数は [e2e](https://e2e.com) の `@e2e-dev/web` にそろえてある。使える物は [types/test.d.ts](types/test.d.ts)
- e2e と違い、`test` は前の画面の続きから始まる。このため、同じファイルを `e2e run` でそのまま流すことはできない
- API の返事は `browser.route()` で替える
- 俯瞰の「ここから分ける」と「新しいフロー」は、言葉だけの `test.todo` をファイルに足す。agent がその中身を書く
- 保存領域は空の仮の物で、本人の物は変えない。cookie と API は本物なので、書き込みの通信は、流すボタンを押した時だけ送る
- 写した画面と `fetch` の返事は、そのブラウザの IndexedDB にだけ置く
- CI で流す口はまだ無い。サーバーで描く画面のデータ、XHR・WebSocket・SSE、時刻と乱数は、画面を開き直した時に再現しない

## コメント

`.debug-mode/comments.json`（commit しない）。agent はこれを読み、返信を `replies` に `{ "by": "agent", "text": "…" }` で足し、直したら `"done": true` にする。画面には数秒で出る。

Vite を使わないサーバーは、`debugServer()` に `/__debug-mode/` の依頼を渡し、HTML を `inject()` に通す（例は `src/dev.ts`）。
