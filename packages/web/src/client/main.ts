import { begin } from "./app.ts";
import { boarded } from "./device.ts";
import { hired } from "./inside.ts";
import { marks } from "./store.ts";
import { dressed } from "./theme.ts";

dressed(marks.get("theme"));
if (!hired() && !boarded()) begin();
