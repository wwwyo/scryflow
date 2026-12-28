# specflow

[English](../README.md)

動いているアプリの中で、機能とユーザーフローを俯瞰し、画面を指して話すと agent への直しの依頼になる。何のための機能か、どんな画面が続くか、要素が何のためにあるかを書くと、同じファイルがそのまま test になる。`vite` と `vite preview` でだけ動き、build した物には入らない。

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

コメントはどちらでも書ける。画面と要素のほか、Requirements では要件の文、Tests ではフローと画面の行も押せる。

右上のボタンで、画面の大きさと theme を選ぶ。俯瞰にもアプリにも効く。theme で替わるのは `prefers-color-scheme` と `color-scheme` で、アプリが自分で持つ切り替えは変わらない。

キーは、俯瞰との行き来が Alt+V、コメントが Alt+C、左の欄が Alt+R。ツールの文字は英語。要件・フロー・画面の名前は、自分の言葉で書く。

俯瞰に出るのは、選んだフロー1本。

### 書き方

`specs/<機能>.md` に要件を、`specs/<機能>.flow.ts` に操作の流れを書き、commit する。要件だけ先に書いても、俯瞰に出る。

```md
# 買い忘れを無くす

店で、買う物を1つも忘れない。
```

```ts
import { sf } from "specflow";
import text from "./shopping.md";

const add = sf
  .flow("思い出した物を足す")
  .step("買う物の一覧が出る", {
    act: ({ app }) => app.open("/"),
  })
  .step("足す画面が開く", {
    act: ({ screen }) => screen.getByRole("link", "足す").click(),
    spec: { // act の後の画面で満たす事と、その要素
      "思い出した時に、名前だけで足せる": ({ screen }) => screen.getByLabel("名前"),
    },
  })
  .todo("店の売り場の順に並ぶ"); // まだ無い所

const refuse = sf
  .flow("名前が無ければ断る", { from: add.at("足す画面が開く") })
  .step("理由が出る", {
    act: ({ screen }) => screen.getByRole("button", "保存").click(),
  });

export const shopping = sf.spec(text, { flows: [add, refuse] });
```

- `# ` の行が機能の名前になる。ページではなく、使う人がやりたい事にする。続きには、決めた事のように、画面のどの要素にも付かない話を書く
- `from` には、別の flow のどの step の後から始まるかを書く。無い step の名前は型で止まる
- flow は、別の `*.flow.ts` に書いて `export` し、同じ名前で import して `flows` に並べる
- 要件を付けた要素が見えなければ、その step が赤くなる。文を指すと、要素が青くなる。細かい所は、`act` の中の `sf.expect` で確かめる
- 機能と要素の要件は、俯瞰ではフローの左に、画面を開いている間は左の欄の一覧の下に出る
- 名前と引数は [e2e](https://e2e.com) の `@e2e-dev/web` にそろえてある。使える物は [types/index.d.ts](../types/index.d.ts)
- API の返事は `browser.route()` で替える
- コメントで頼まれた画面は、agent がまず `.todo` で足し、できたら `.step` に替える。`.todo` の間は Requirements にだけ点線で出る
- 保存領域は空の仮の物で、本人の物は変えない。cookie と API は本物なので、書き込みの通信は、▶ を押した時だけ送る
- 写した画面と `fetch` の返事は、そのブラウザの IndexedDB にだけ置く
- CI で流す口はまだ無い。サーバーで描く画面のデータ、XHR・WebSocket・SSE、時刻と乱数は、画面を開き直した時に再現しない

### コメント

`.specflow/comments.json`（commit しない）。`screen` と `file` が、どのフローのどの画面かを指す。`places` が空なら、フロー全体への要望。agent はこれを読み、返信を `replies` に `{ "by": "agent", "text": "…" }` で足し、直したら `"done": true` にする。画面には数秒で出る。

所を押すと聞き始め、話した言葉がコメントに入る。打ち始めると止まり、マイクを押すと声を使わない設定になる。ブラウザの音声認識を使うので、Chrome は音声を Google に送る。

Vite を使わないサーバーは、`specflow/server` の `specflowServer()` に `/__specflow/` の依頼を渡し、HTML を `inject()` に通す。

## ライセンス

[MIT](../LICENSE)。同梱する package の license は `dist/THIRD-PARTY-NOTICES.md` にある。
