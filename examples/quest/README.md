# Recipe guide for Meta Quest

A mixed reality app for scryflow to point at: a recipe card, the ingredients and a timer float over the kitchen counter. It is built with Meta's [Immersive Web SDK](https://iwsdk.dev), so it runs in the Quest browser and in a Quest emulator on a desktop, with no headset.

It is not part of the bun workspace, because the SDK needs a hoisted `node_modules`. Its own `bunfig.toml` sets that.

```bash
cd examples/quest
bun install
bun run dev
```

- **Emulator**: `bun run dev` opens a Chromium window with an emulated Quest 3 in a kitchen. Press Enter XR.
- **Headset**: on the same Wi-Fi, open the Network URL that `bunx iwsdk dev status` prints in the Quest browser, and accept the certificate warning.
- **State**: the step and the timer are in the `Guide` component (`src/guide-component.ts`). `bunx iwsdk ecs set-component` jumps to any step, in the emulator and on a headset.
