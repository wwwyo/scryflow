# debug-mode（試作）

アプリを触るだけで操作と画面が記録され、同じ URL の中で俯瞰できる。枠を押すと、その状態の本物に戻る。`vite` と `vite preview` でだけ動き、build した物には入らない。

```ts
// vite.config.ts
import { debugMode } from "debug-mode/vite";
export default defineConfig({ plugins: [debugMode()] });
```

| 操作 | キー |
| --- | --- |
| 俯瞰 | Alt+V |
| 要素を押してコメント | Alt+C |
| 要件とコメントの欄 | Alt+R |
| 図の拡大・縮小・全体（俯瞰の間） | + − 0 |

## 記録

- 操作を1つするごとに、返事が届いて動きが止まった後の画面を枠にする。続けて打った字は、まとめて1つの操作にする
- 枠は操作した順に番号を付けて並べ、端で折り返す。枠を押して本物に戻り、別の操作をすると枝分かれする
- 残す物は、画面の HTML、開いた時の URL と保存領域、操作、`fetch` の返事。そのブラウザの IndexedDB にだけ置き、200 を超えたら古い物から消す。password の欄に打った字は残さない
- 再現しないもの: サーバーで描く画面のデータ、XHR・WebSocket・SSE、画面側で読む今の時刻と乱数、cookie

## 要件とコメント

- 要件は `design/screens/<機能>/*.md` に書く。`- 名前: 文` の行が、画面の要素とつなげる要件になる。つなぎ先は同じ場所の `links.json`
- コメントは `.debug-mode/comments.json`（commit しない）。agent はこれを読み、返信を `replies` に `{ "by": "agent", "text": "…" }` で足し、直したら `"done": true` にする。画面には数秒で出る

Vite を使わないサーバーは、`debugServer()` に `/__debug-mode/` の依頼を渡し、HTML を `inject()` に通す（例は `src/dev.ts`）。
