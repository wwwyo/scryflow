# specflow

[English](../README.md)

動いているアプリの中で、機能とユーザーフローを俯瞰し、画面を指して話すと agent への直しの依頼になる。フローは E2E テストの形で書き、1つの `test` が1枚の画面として並ぶ。`vite` と `vite preview` でだけ動き、build した物には入らない。

試作中で、書き方は変わることがある。

## QuickStart

```bash
bun add -d https://github.com/wwwyo/specflow/releases/download/v0.1.0/specflow-0.1.0.tgz
```

```ts
// vite.config.ts
import { specflow } from "specflow/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [specflow()] });
```

`vite` を起動して、画面の下の Overview を押す。書き方の見本は [example](../example)。

## 使い方

| モード | する事 |
| --- | --- |
| Requirements | 何を作るかを決める。要件とフローを読む |
| Tests | できているかを確かめる。機能の右端の ▶ でフローを流し、だめな所を赤く出す |

コメントはどちらでも書ける。画面と要素のほか、Requirements では要件の文、Tests ではテストケースの行も押せる。

右上のボタンで、画面の大きさと theme を選ぶ。俯瞰にもアプリにも効く。theme で替わるのは `prefers-color-scheme` と `color-scheme` で、アプリが自分で持つ切り替えは変わらない。

キーは、俯瞰との行き来が Alt+V、コメントが Alt+C、左の欄が Alt+R。ツールの文字は英語。要件・フロー・画面の名前は、自分の言葉で書く。

俯瞰に出るのは、選んだフロー1本。

### 要件

テストの隣の `tests/<機能>.md` に書く。`- empty: 文` のように名前を付けた要件は、`expect(要素, "empty")` で指すと、その画面の下に文が出る。ファイルの中身は、俯瞰ではフローの左に、画面を開いている間は左の欄の一覧の下に出る。文を指すと、満たしている要素が青くなる。

### フロー

`tests/<機能>.e2e.ts` に書き、commit する。

```ts
import { describe, expect, test } from "specflow/test";

describe("買い忘れを無くす", () => {                   // 機能
  describe("思い出した物を足す", () => {              // フロー
    test("買う物の一覧が出る", async ({ app }) => {     // 画面
      await app.open("/");
    });
    test("足す画面が開く", async ({ screen }) => {
      await screen.getByRole("link", "足す").click();
    });
    describe("名前が無ければ断る", () => {            // すぐ上の画面から分かれたフロー
      test("理由が出る", async ({ screen }) => {
        await screen.getByRole("button", "保存").click();
        await expect(screen.getByRole("alert"), "empty").toBeVisible(); // 要件 empty を満たす所
      });
    });
    test.todo("店の売り場の順に並ぶ");                // まだ無い画面
  });
});
```

- いちばん上の `describe` は、ページではなく、使う人がやりたい事にする。1つのフローは、要るだけページをまたぐ
- 名前と引数は [e2e](https://e2e.com) の `@e2e-dev/web` にそろえてある。使える物は [types/test.d.ts](../types/test.d.ts)
- e2e と違い、`test` は前の画面の続きから始まる。このため、同じファイルを `e2e run` でそのまま流すことはできない
- API の返事は `browser.route()` で替える
- コメントで頼まれた画面は、agent がまず `test.todo` で足し、できたら中身を書く。`test.todo` は Requirements にだけ点線で出る
- 保存領域は空の仮の物で、本人の物は変えない。cookie と API は本物なので、書き込みの通信は、▶ を押した時だけ送る
- 写した画面と `fetch` の返事は、そのブラウザの IndexedDB にだけ置く
- CI で流す口はまだ無い。サーバーで描く画面のデータ、XHR・WebSocket・SSE、時刻と乱数は、画面を開き直した時に再現しない

### コメント

`.specflow/comments.json`（commit しない）。`screen` と `file` が、どのフローのどの画面かを指す。`places` が空なら、フロー全体への要望。agent はこれを読み、返信を `replies` に `{ "by": "agent", "text": "…" }` で足し、直したら `"done": true` にする。画面には数秒で出る。

所を押すと聞き始め、話した言葉がコメントに入る。打ち始めると止まり、マイクを押すと声を使わない設定になる。ブラウザの音声認識を使うので、Chrome は音声を Google に送る。

Vite を使わないサーバーは、`specflow/server` の `specflowServer()` に `/__specflow/` の依頼を渡し、HTML を `inject()` に通す。

## ライセンス

[MIT](../LICENSE)。同梱する package の license は `dist/THIRD-PARTY-NOTICES.md` にある。
