// アプリを触ると、操作と画面が自動で記録される → 俯瞰でユーザーフローを見渡す → 枠を押して、その状態の本物に戻る。
import { hired } from "./inside.ts";
import { begin } from "./app.ts";

if (!hired()) begin();
