// runtime と editor が別々に読むので、副作用を置かない。
import { AssetType, defineAssets } from "@iwsdk/core";
import { createTimerRing } from "./scene-assets/timer.scene-asset.ts";

const panel = (file: string, name: string) => ({
  url: `${import.meta.env.BASE_URL}ui/${file}`,
  type: AssetType.UIKitML,
  name,
});

export default defineAssets({
  "guide-card": panel("guide.uikitml", "Guide card"),
  "ingredients-panel": panel("ingredients.uikitml", "Ingredients"),
  "timer-panel": panel("timer.uikitml", "Timer"),
  "timer-ring": createTimerRing(),
});
