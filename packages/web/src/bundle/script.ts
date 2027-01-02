import { build, type Plugin } from "vite";

export async function script(
  entry: string,
  minify: boolean,
  plugins: Plugin[] = [],
) {
  const out = await build({
    configFile: false,
    logLevel: "silent",
    plugins,
    build: {
      write: false,
      minify,
      // 縮めると、接頭辞の無い backdrop-filter が消える: https://github.com/parcel-bundler/lightningcss/issues/695
      cssMinify: false,
      lib: { entry, formats: ["iife"], name: "scryflow" },
    },
  });
  const [first] = [out].flat();
  if (!first || !("output" in first))
    throw new Error("scryflow failed to build");
  return first.output[0];
}
