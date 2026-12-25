// フローをテストの形で書く → 俯瞰で流れを見渡す → 枠を押して、その画面の本物を触る。
import { hired } from "./inside.ts";
import { begin } from "./app.ts";

if (!hired()) begin();
