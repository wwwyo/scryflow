// debug mode の script を配り、要件（proto と同じ置き方の markdown）を読み、コメントと要件のつなぎ先をファイルに残す。
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { markdown, titled } from "./src/markdown.ts";
import { PATH } from "./src/path.ts";
import type { Comment, CommentChange, Design, Feature, Spot } from "./src/types.ts";

export { PATH } from "./src/path.ts";
export const inject = (html: string) => html.replace(/<head[^>]*>/i, (head) => `${head}<script src="${PATH}/script.js"></script>`);

/** アプリの script より先に動かすため、1つの classic script にまとめる */
async function script() {
  const out = await build({
    configFile: false,
    logLevel: "warn",
    // 縮めると、Chrome に要る接頭辞の無い backdrop-filter が消える
    build: { write: false, cssMinify: false, lib: { entry: fileURLToPath(new URL("./src/main.ts", import.meta.url)), formats: ["iife"], name: "debugMode" } },
  });
  const [first] = [out].flat();
  if (!first || !("output" in first)) throw new Error("debug mode の build に失敗しました");
  return first.output[0].code;
}

const read = <T>(file: string, none: T): T => existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : none;
const write = (file: string, value: unknown) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
};

export interface Options {
  /** `screens/<機能>/*.md` に要件を置くフォルダ */
  design?: string;
}
/** PATH の下への依頼に答える */
export function debugServer(root: string, { design = "design" }: Options = {}) {
  let code: Promise<string> | undefined;
  const screens = join(root, design, "screens");
  const kept = join(root, ".debug-mode");
  const file = join(kept, "comments.json");
  const linksOf = (id: string) => join(screens, id, "links.json");
  const features = (): Feature[] => !existsSync(screens) ? [] : readdirSync(screens, { withFileTypes: true }).filter((x) => x.isDirectory()).map(({ name: id }) => ({
    id,
    docs: readdirSync(join(screens, id)).filter((name) => name.endsWith(".md")).sort().map((name) => {
      const [title, rest] = titled(readFileSync(join(screens, id, name), "utf8"));
      return { title: title || name, blocks: markdown(rest) };
    }),
    links: read(linksOf(id), {}),
  }));
  const comments = () => read<Comment[]>(file, []);
  const put = (change: CommentChange) => {
    const all = comments();
    const old = all.find(({ id }) => id === change.id);
    if ("gone" in change) return write(file, all.filter((x) => x !== old));
    const { reply, ...rest } = change;
    const next = { ...old, ...rest, ...reply && { done: false, replies: [...old?.replies ?? [], { by: "person", text: reply }] } } as Comment;
    if (!existsSync(kept)) { mkdirSync(kept); writeFileSync(join(kept, ".gitignore"), "*\n"); }
    write(file, old ? all.map((x) => (x === old ? next : x)) : [...all, next]);
  };
  const link = ({ feature, item, spots }: { feature: string; item: string; spots: Spot[] }) => {
    if (!features().some(({ id }) => id === feature)) throw new Error(`${feature} という機能はありません`);
    const { [item]: _, ...others } = read<Feature["links"]>(linksOf(feature), {});
    write(linksOf(feature), spots.length ? { ...others, [item]: spots } : others);
  };

  return async (request: Request): Promise<Response> => {
    const { pathname, hostname } = new URL(request.url);
    // 別のサイトのページから、手元のファイルを読み書きされないようにする
    if (!["localhost", "127.0.0.1", "[::1]"].includes(hostname) || !["same-origin", null].includes(request.headers.get("sec-fetch-site"))) return new Response("この端末からだけ使えます", { status: 403 });
    const asked = `${request.method} ${pathname.slice(PATH.length)}`;
    if (asked === "GET /script.js") return new Response(await (code ??= script()), { headers: { "content-type": "text/javascript; charset=utf-8" } });
    if (request.method === "POST" && request.headers.get("content-type") !== "application/json") return new Response("JSON で送ってください", { status: 415 });
    if (asked === "POST /comment") put(await request.json());
    else if (asked === "POST /link") link(await request.json());
    else if (asked !== "GET /design") return new Response("Not Found", { status: 404 });
    return Response.json({ features: features(), comments: comments() } satisfies Design, { headers: { "cache-control": "no-store" } });
  };
}
