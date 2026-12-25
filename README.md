# debug-mode（試作）

アプリを触りながら画面の状態を残し、同じ URL の中で俯瞰して、枠を押すとその状態の本物に戻る。`vite` と `vite preview` でだけ動き、build した物には入らない。

```ts
// vite.config.ts
import { debugMode } from "debug-mode/vite";
export default defineConfig({ plugins: [debugMode()] });
```

| 操作 | キー |
| --- | --- |
| この状態を残す | Alt+S |
| 俯瞰を開く・閉じる | Alt+V |

- 残す物は、画面の HTML（rrweb-snapshot）、開いた時の URL と保存領域、押した操作、`fetch` の返事。戻す時は、同じ返事を返しながら操作をやり直す
- 残した物はそのブラウザの IndexedDB にだけ置く。password の欄に打った字は残さない
- 再現しないもの: サーバーで描く画面のデータ、XHR・WebSocket・SSE、画面側で読む今の時刻と乱数、cookie
- Vite を使わないサーバーは、`script()` を `PATH` で配り、HTML を `inject()` に通す（例は `src/dev.ts`）
