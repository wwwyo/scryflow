import { build, type Plugin } from "vite";

/** 1つの classic script にまとめる */
export async function script(
  entry: string,
  minify: boolean,
  plugins: Plugin[] = [],
) {
  const out = await build({
    configFile: false,
    logLevel: "silent",
    plugins,
    // React は process.env.NODE_ENV を読む。lib の build は置き換えないので、ここで決める
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    // 縮めると、Chrome に要る接頭辞の無い backdrop-filter が消える
    build: {
      write: false,
      minify,
      cssMinify: false,
      lib: { entry, formats: ["iife"], name: "scryflow" },
    },
  });
  const [first] = [out].flat();
  if (!first || !("output" in first))
    throw new Error("scryflow failed to build");
  return first.output[0];
}
