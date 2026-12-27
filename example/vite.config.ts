import { debugMode } from "debug-mode/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [debugMode()] });
