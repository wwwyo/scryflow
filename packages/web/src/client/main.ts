import { begin } from "./app.ts";
import { boarded } from "./device.ts";
import { hired } from "./inside.ts";
import { kit } from "./kit.ts";
import { PATH } from "./path.ts";
import { marks } from "./store.ts";
import { dressed } from "./theme.ts";

dressed(marks.get("theme"));
if (location.pathname === `${PATH}/cli`) kit();
else if (!hired() && !boarded()) begin();
