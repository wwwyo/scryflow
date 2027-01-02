// フローをテストの形で書く → 俯瞰で流れを見渡す → 枠を押して、その画面の本物を触る。
import { begin } from "./app.ts";
import { boarded } from "./device.ts";
import { hired } from "./inside.ts";
import { marks } from "./store.ts";
import { dressed } from "./theme.ts";

dressed(marks.get("theme"));
if (!hired() && !boarded()) begin();
