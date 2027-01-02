import { iwsdkDev } from "@iwsdk/vite-plugin-dev";
import { defineConfig } from "vite";

const ui = [
  "three",
  "@pmndrs/uikit",
  "@pmndrs/uikit-horizon",
  "@pmndrs/uikit-lucide",
];

export default defineConfig({
  plugins: [iwsdkDev()],
  server: { host: "0.0.0.0", port: 8081 },
  build: { target: "esnext" },
  // UIKitML が three と uikit をもう1組読むと、部品の instanceof が合わなくなる
  resolve: { dedupe: ui },
  optimizeDeps: { include: [...ui, "@drawcall/uikitml"] },
  base: "./",
});
