<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../apps/web/public/logo-dark.svg">
    <img src="../apps/web/public/logo-light.svg" alt="scryflow" width="220">
  </picture>
</h1>

[English](../README.md)

動いているアプリの中で、機能とユーザーフローを俯瞰し、画面を指して話すと agent への直しの依頼になる。何のための機能か、どんな画面が続くか、要素が何のためにあるかを書くと、同じファイルがそのまま test になる。`vite` と `vite preview` でだけ動き、build した物には入らない。

試作中で、書き方は変わることがある。

## QuickStart

```bash
bun add -d scryflow
```

```ts
// vite.config.ts
import { scryflow } from "scryflow/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [scryflow()] });
```

`vite` を起動して、画面の下の Overview を押す。書き方の見本は [examples/web](../examples/web)。

## 使い方

| モード | する事 |
| --- | --- |
| Requirements | 何を作るかを決める。要件とフローを読む |
| Tests | できているかを確かめる。機能の右端の ▶ でフローを流し、だめな所を赤く出す。terminal からは、dev server を立てたまま `npx scryflow run --url http://localhost:5173`。`render --url … "<機能>/<フロー>/<画面>"` は、その画面を PNG に書く |

コメントはどちらでも書ける。画面と要素のほか、Requirements では要件の文、Tests ではフローと画面の行も押せる。

右上のフォルダのボタンで、フローのファイルと、そこから import した Markdown を全部並べ、選んで読める。隣のボタンで、画面の大きさと theme を選ぶ。俯瞰にもアプリにも効く。theme で替わるのは `prefers-color-scheme` と `color-scheme` で、アプリが自分で持つ切り替えは変わらない。

キーは、俯瞰との行き来が Alt+V、コメントが Alt+C、左の欄が Alt+R。ツールの文字は英語。要件・フロー・画面の名前は、自分の言葉で書く。

俯瞰には、選んだ機能のフローが全部並ぶ。分けたフローは、元の画面の右下から始まる。左でフローか画面を押すと、そこに近づく。

### 書き方

`<機能>.flow.ts` に操作の流れと要件を書き、commit する。置き場所は決まっていない。画面のコードの隣でも、1つのフォルダにまとめてもよい。別の名前や場所で拾うなら、`scryflow({ include: "flows/**/*.scry.ts" })` のように glob を渡す。glob はいくつでも渡せて、`**/*.flow.ts` の代わりになる。`node_modules` と `dist` と、`.` で始まるフォルダは見ない。

```ts
import { sf } from "scryflow";
import text from "./shopping.md"; // 何のための機能か

const add = sf
  .flow("思い出した物を足す", { note: "売り場で片手で使う" })
  .step("買う物の一覧が出る", {
    act: ({ app }) => app.open("/"),
  })
  .step("足す画面が開く", {
    act: ({ screen }) => screen.getByRole("link", "足す").click(),
    expect: { // この画面の仕様。test で確かめる
      "開いたら、名前の欄だけが出る": ({ screen }) => screen.getByLabel("名前"),
    },
    note: "値段の欄は、わざと置かない", // 仕様以外の事
  })
  .todo("店の売り場の順に並ぶ", { expect: "順は店ごとに覚える" }); // まだ無い所

const refuse = sf
  .flow("名前が無ければ断る", { from: add.at("足す画面が開く") })
  .step("理由が出る", {
    act: ({ screen }) => screen.getByRole("button", "保存").click(),
  });

export const shopping = sf.spec(text, { flows: [add, refuse] });
```

- `expect` は画面の仕様。要素を返すと見えるかを、ほかの事は `sf.expect` で確かめる。文だけなら、出すだけで確かめない。`act` の中にも `sf.expect` を書けるが、画面には出ない
- `note` は仕様以外の事。flow にも step にも書け、文・`{ name, text }`・import した Markdown・`{ "文": 要素を返す関数 }` のどれか。何個も書く時は配列にする
- 仕様と note は画面の周りの、付けた要素の近くに出る。要件の紙と長い note は、押すと全画面で読める
- 機能は `sf.spec(text, { flows })`。`text` は Markdown でも文でもよく、1つのファイルに何個も書ける
- `from` には、別の flow のどの step の後から始まるかを書く。無い step の名前は型で止まる
- 名前と引数は [e2e](https://e2e.com) の `@e2e-dev/web` にそろえてある。使える物は [types/index.d.ts](../packages/web/types/index.d.ts)
- 保存領域は空の仮の物で、本人の物は変えない。cookie と API は本物なので、書き込みの通信は、▶ を押した時か、`scryflow run` か `render` で流した時だけ送る
- 写した画面と `fetch` の返事は、そのブラウザの IndexedDB にだけ置く
- `scryflow run` と `render` は、動いているアプリと、手元の Chrome・Chromium・Edge を使う。見つからなければ `CHROME_PATH` で渡す。1つでも落ちると 1 で終わる
- サーバーで描く画面のデータ、XHR・WebSocket・SSE、時刻と乱数は、画面を開き直した時に再現しない

### agent に書いてもらう

書き方・流し方・コメントへの答え方は、package の中の [skill](../skills/scryflow/SKILL.md) にある。link で置くと、入れた版といつも同じになる。`.agents/skills` を読む agent には、同じ link をそこに置く。

```bash
mkdir -p .claude/skills
ln -s ../../node_modules/scryflow/skills/scryflow .claude/skills/scryflow
```

### コメント

コメントには絵を貼るか添えられる。project の外の `~/.local/state/scryflow/` に残り、同じ repo の worktree は同じコメントを見る。agent は `npx scryflow comments` で読み、直して `comments reply` で返信し、`comments resolve` で解決にする。返信は画面に数秒で出る。

所を押すと聞き始め、話した言葉がコメントに入る。打ち始めると止まり、マイクを押すと声を使わない設定になる。ブラウザの音声認識を使うので、Chrome は音声を Google に送る。

Vite を使わないサーバーは、`scryflow/server` の `scryflowServer(root, { include })` に `/__scryflow/` の依頼を渡し、HTML を `inject()` に通す。

## ライセンス

[MIT](../LICENSE)。同梱する package の license は `dist/THIRD-PARTY-NOTICES.md` にある。
