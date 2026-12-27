# debug-mode（試作）

動いているアプリの中で、機能とユーザーフローを俯瞰できる。フローは E2E テストの形で書き、俯瞰がそのまま流して、1つの `test` を1枚の画面にする。`vite` と `vite preview` でだけ動き、build した物には入らない。

```ts
// vite.config.ts
import { debugMode } from "debug-mode/vite";
export default defineConfig({ plugins: [debugMode()] });
```

| モード | する事 |
| --- | --- |
| Requirements | 何を作るかを決める。要件とフローを読む |
| Tests | できているかを確かめる。機能の右端の ▶ でフローを流し、だめな所を赤く出す |

コメントはどちらでも書ける。画面と要素のほか、Requirements では要件の文、Tests ではテストケースの行も押せる。

キーは、俯瞰との行き来が Alt+V、コメントが Alt+C、左の欄が Alt+R。ツールの文字は英語、要件・フロー・画面の名前は日本語で書く。

俯瞰に出るのは、選んだフロー1本。

## 要件

テストの隣の `tests/<機能>.md` に、[proto](https://github.com/wwwyo/skills/tree/main/plugins/core/skills/proto) と同じ書き方で書く。`- limit: 文` のように名前を付けた要件は、`expect(要素, "limit")` で指すと、その画面の下に文が出る。左の欄では、機能の右の紙の印から読める。

## フロー

`tests/<機能>.e2e.ts` に書き、commit する。

```ts
import { describe, expect, test } from "debug-mode/test";

describe("Cloudflare の請求を抑える", () => {        // 機能
  describe("請求が増えそうかを見る", () => {          // フロー
    test("行き先の一覧が出る", async ({ app }) => {     // 画面
      await app.open("/");
    });
    test("月末の請求見込みが出る", async ({ screen }) => {
      await screen.getByRole("link", /^Cloudflare 利用状況/).click();
      await expect(screen.getByText("月末の請求見込み"), "bill").toBeVisible(); // 要件 bill を満たす所
    });
    describe("増え続けている項目を見分ける", () => {  // すぐ上の画面から分かれたフロー
      test("KV 読み取りの推移に替わる", async ({ screen }) => {
        await screen.getByRole("button", "KV 読み取り").click();
      });
    });
    test.todo("CSV を保存できる");                    // まだ無い画面
  });
});
```

- いちばん上の `describe` は、ページではなく、使う人がやりたい事にする。1つのフローは、要るだけページをまたぐ
- 名前と引数は [e2e](https://e2e.com) の `@e2e-dev/web` にそろえてある。使える物は [types/test.d.ts](types/test.d.ts)
- e2e と違い、`test` は前の画面の続きから始まる。このため、同じファイルを `e2e run` でそのまま流すことはできない
- API の返事は `browser.route()` で替える
- フローは agent が書く。コメントで頼まれた画面を、まず `test.todo` で足し、できたら中身を書く。`test.todo` は Requirements にだけ点線で出る
- 保存領域は空の仮の物で、本人の物は変えない。cookie と API は本物なので、書き込みの通信は、▶ を押した時だけ送る
- 写した画面と `fetch` の返事は、そのブラウザの IndexedDB にだけ置く
- CI で流す口はまだ無い。サーバーで描く画面のデータ、XHR・WebSocket・SSE、時刻と乱数は、画面を開き直した時に再現しない

## コメント

`.debug-mode/comments.json`（commit しない）。`screen` と `file` が、どのフローのどの画面かを指す。`places` が空なら、フロー全体への要望。agent はこれを読み、返信を `replies` に `{ "by": "agent", "text": "…" }` で足し、直したら `"done": true` にする。画面には数秒で出る。

所を押すと聞き始め、話した言葉がコメントに入る。打ち始めると止まり、マイクを押すと声を使わない設定になる。ブラウザの音声認識を使うので、Chrome は音声を Google に送る。

Vite を使わないサーバーは、`debugServer()` に `/__debug-mode/` の依頼を渡し、HTML を `inject()` に通す（例は `src/dev.ts`）。

## 作り

画面の部品は [UI SDK](https://ui-sdk.dev) と [Lit](https://lit.dev)、icon は [Phosphor](https://phosphoricons.com)。
