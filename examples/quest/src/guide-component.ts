// ガイドの状態。外から読んで書けるよう、ECS の component に置く。
import { createComponent, Types } from "@iwsdk/core";

export const Guide = createComponent("Guide", {
  /** -1 は材料の確認、0 からは step、最後の次は出来上がり */
  at: { type: Types.Int8, default: -1 },
  timerLeft: { type: Types.Float32, default: 0 },
  timerRunning: { type: Types.Boolean, default: false },
});
