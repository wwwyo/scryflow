// debug mode の script を配り、ユーザーフローとコメントをファイルに残す。
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { PATH } from "./src/path.ts";
import type { Comment, CommentChange, Design, Feature, Place, Spot } from "./src/types.ts";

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

/** 操作1つを1行にして、差分で読めるようにする */
const lined = ({ title, flows }: Omit<Feature, "id">) => {
  const rows = (items: string[], indent: string) => items.length ? `[\n${items.map((x) => `${indent}  ${x}`).join(",\n")}\n${indent}]` : "[]";
  const flow = ({ steps, ...rest }: Feature["flows"][number]) => `${JSON.stringify(rest).slice(0, -1)}, "steps": ${rows(steps.map((step) => JSON.stringify(step)), "    ")} }`;
  return `{\n  "title": ${JSON.stringify(title)},\n  "flows": ${rows(flows.map(flow), "  ")}\n}\n`;
};

export interface Options {
  /** `flows/<機能>.json` にユーザーフローを置くフォルダ */
  design?: string;
}
/** PATH の下への依頼に答える */
export function debugServer(root: string, { design = "design" }: Options = {}) {
  let code: Promise<string> | undefined;
  const flows = join(root, design, "flows");
  const kept = join(root, ".debug-mode");
  const file = join(kept, "comments.json");
  const features = (): Feature[] => !existsSync(flows) ? [] : readdirSync(flows).filter((name) => name.endsWith(".json")).sort().map((name) => ({ id: name.slice(0, -5), ...read(join(flows, name), { title: name, flows: [] }) }));
  /** 1か所だけに付けていた頃の書き方も読む */
  type Old = Omit<Comment, "places"> & Omit<Place, keyof Spot> & { spot: Spot };
  const comments = () => read<(Comment | Old)[]>(file, []).map((x): Comment => {
    if ("places" in x) return x;
    const { spot, state, html, ...rest } = x;
    return { ...rest, places: [{ ...spot, state, html }] };
  });
  const put = (change: CommentChange) => {
    const all = comments();
    const old = all.find(({ id }) => id === change.id);
    if ("gone" in change) return write(file, all.filter((x) => x !== old));
    const { reply, ...rest } = change;
    const next = { ...old, ...rest, ...reply && { done: false, replies: [...old?.replies ?? [], { by: "person", text: reply }] } } as Comment;
    if (!existsSync(kept)) { mkdirSync(kept); writeFileSync(join(kept, ".gitignore"), "*\n"); }
    write(file, old ? all.map((x) => (x === old ? next : x)) : [...all, next]);
  };
  const save = ({ id, title, flows: all }: Feature) => {
    if (!/^[\p{L}\p{N}_-]+$/u.test(id)) throw new Error(`${id} は機能の名前に使えません`);
    mkdirSync(flows, { recursive: true });
    writeFileSync(join(flows, `${id}.json`), lined({ title, flows: all }));
  };

  return async (request: Request): Promise<Response> => {
    const { pathname, hostname } = new URL(request.url);
    // 別のサイトのページから、手元のファイルを読み書きされないようにする
    if (!["localhost", "127.0.0.1", "[::1]"].includes(hostname) || !["same-origin", null].includes(request.headers.get("sec-fetch-site"))) return new Response("この端末からだけ使えます", { status: 403 });
    const asked = `${request.method} ${pathname.slice(PATH.length)}`;
    if (asked === "GET /script.js") return new Response(await (code ??= script()), { headers: { "content-type": "text/javascript; charset=utf-8" } });
    if (request.method === "POST" && request.headers.get("content-type") !== "application/json") return new Response("JSON で送ってください", { status: 415 });
    if (asked === "POST /comment") put(await request.json());
    else if (asked === "POST /feature") save(await request.json());
    else if (asked !== "GET /design") return new Response("Not Found", { status: 404 });
    return Response.json({ features: features(), comments: comments() } satisfies Design, { headers: { "cache-control": "no-store" } });
  };
}
