# debug-mode（試作）

動いているアプリの中で、機能とユーザーフローを俯瞰できる。フローは E2E テストと同じく、要素と操作のデータで持ち、その場で流せる。`vite` と `vite preview` でだけ動き、build した物には入らない。

```ts
// vite.config.ts
import { debugMode } from "debug-mode/vite";
export default defineConfig({ plugins: [debugMode()] });
```

| 操作 | キー |
| --- | --- |
| 俯瞰と本物の画面の行き来 | Alt+V |
| コメント（押す・ドラッグで囲む・⇧ で足す） | Alt+C |
| フローの一覧（俯瞰の間） | Alt+R |
| 図の拡大・縮小・全体（俯瞰の間） | + − 0 |

## フロー

`design/flows/<機能>.json` に置き、commit する。

- `start` は、開くページ（`open`）か、分けた元（`from` のフローの操作を `after` 個した後）
- `steps` は操作。`at` は要素の CSS パス、`label` は押す物の名前。`at` の先が別の名前になっていたら、同じ名前の要素を探す
- `sees` は、その画面で見えているはずの要素。`text` があれば字も確かめる
- `swap` は、API の返事を空・エラー・届かないのどれかに替えて流す
- `kind: "todo"` は、まだ画面に無い操作。実装したら、本物の操作に書き換えるか、「触って続きを足す」で置き換える

流す時は、空の保存領域で始めから操作し、1つごとに画面を写す。cookie と API は本物なので、書き込みのあるフローは、流すボタンを押した時だけ書き込みを送る。CI で流す口はまだ無い。

## 記録

- 触った操作は全部記録し、操作1つを1枠にする。フローのとおりに触っている間は増えない。外れた所からは点線の枝になり、名前を付けるとフローになる
- 画面と `fetch` の返事は、そのブラウザの IndexedDB にだけ置く。フローにすると、打った字は JSON に入る（password の欄は除く）
- 再現しないもの: サーバーで描く画面のデータ、XHR・WebSocket・SSE、画面側で読む今の時刻と乱数、cookie

## コメント

`.debug-mode/comments.json`（commit しない）。agent はこれを読み、返信を `replies` に `{ "by": "agent", "text": "…" }` で足し、直したら `"done": true` にする。画面には数秒で出る。

Vite を使わないサーバーは、`debugServer()` に `/__debug-mode/` の依頼を渡し、HTML を `inject()` に通す（例は `src/dev.ts`）。
