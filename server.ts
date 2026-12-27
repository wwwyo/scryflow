// debug mode の script と、テストのファイルをまとめた script を配り、コメントをファイルに残す。画面側の script は build.ts が隣に作る。
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";
import { build, type Plugin } from "vite";
import { PATH } from "./src/path.ts";
import type {
  Comment,
  CommentChange,
  Design,
  Place,
  Spot,
} from "./src/types.ts";

export { PATH } from "./src/path.ts";
export const inject = (html: string) =>
  html.replace(
    /<head[^>]*>/i,
    (head) => `${head}<script src="${PATH}/script.js"></script>`,
  );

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
    // 縮めると、Chrome に要る接頭辞の無い backdrop-filter が消える
    build: {
      write: false,
      minify,
      cssMinify: false,
      lib: { entry, formats: ["iife"], name: "debugMode" },
    },
  });
  const [first] = [out].flat();
  if (!first || !("output" in first))
    throw new Error("debug mode failed to build");
  return first.output[0].code;
}
const stamp = (text: string) =>
  createHash("sha1").update(text).digest("hex").slice(0, 12);

const [ENTRY, API] = ["debug-mode:tests", "debug-mode:api"];
/** テストのファイルを全部読む script。`debug-mode/test` は、俯瞰の中の物につなぐ */
const testScript = (root: string, files: string[]) =>
  script(ENTRY, false, [
    {
      name: "debug-mode:tests",
      enforce: "pre",
      // vite は入口の名前を絶対 path に直してから渡す
      resolveId: (id) =>
        id.endsWith(ENTRY) ? ENTRY : id === "debug-mode/test" ? API : undefined,
      load: (id) =>
        id === ENTRY
          ? files
              .map((name) => `import ${JSON.stringify(join(root, name))};`)
              .join("\n")
          : id === API
            ? "export const { describe, test, expect } = window.debugTests;"
            : undefined,
      transform: (code, id) =>
        files.some((name) => join(root, name) === id)
          ? `window.debugTests.file(${JSON.stringify(relative(root, id))}, ${JSON.stringify(stamp(code))});${code}`
          : undefined,
    },
  ]);

const read = <T>(file: string, none: T): T =>
  existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : none;

export interface Options {
  /** ユーザーフローを `<機能>.e2e.ts` に書くフォルダ */
  tests?: string;
}
/** PATH の下への依頼に答える */
export function debugServer(root: string, { tests = "tests" }: Options = {}) {
  let built: { of: string; code: Promise<string> } | undefined;
  const kept = join(root, ".debug-mode");
  const noted = join(kept, "comments.json");

  const files = () =>
    !existsSync(join(root, tests))
      ? []
      : readdirSync(join(root, tests), { recursive: true, encoding: "utf8" })
          .filter((name) => name.endsWith(".e2e.ts"))
          .sort()
          .map((name) => join(tests, name));
  const version = () =>
    stamp(
      files()
        .map((name) => name + readFileSync(join(root, name), "utf8"))
        .join("\n"),
    );
  /** 要件は、テストの隣の `<機能>.md` */
  const docs = () =>
    Object.fromEntries(
      files().flatMap((name) => {
        const doc = join(root, name.replace(/e2e\.ts$/, "md"));
        return existsSync(doc) ? [[name, readFileSync(doc, "utf8")]] : [];
      }),
    );
  /** 読めない時も、理由を画面に出せるように script で返す */
  const testCode = () => {
    const of = version();
    if (built?.of !== of)
      built = {
        of,
        code: testScript(root, files()).catch(
          (e: unknown) =>
            `throw new Error(${JSON.stringify(e instanceof Error ? e.message : String(e))});`,
        ),
      };
    return built.code;
  };

  /** 1か所だけに付けていた頃の書き方も読む */
  type Old = Omit<Comment, "places"> & Omit<Place, keyof Spot> & { spot: Spot };
  const comments = () =>
    read<(Comment | Old)[]>(noted, []).map((x): Comment => {
      if ("places" in x) return x;
      const { spot, state, html, ...rest } = x;
      return { ...rest, places: [{ ...spot, state, html }] };
    });
  const put = (change: CommentChange) => {
    const all = comments();
    const old = all.find(({ id }) => id === change.id);
    if (!existsSync(kept)) {
      mkdirSync(kept);
      writeFileSync(join(kept, ".gitignore"), "*\n");
    }
    const save = (next: Comment[]) =>
      writeFileSync(noted, `${JSON.stringify(next, null, 2)}\n`);
    if ("gone" in change) {
      save(all.filter((x) => x !== old));
      return;
    }
    const { reply, ...rest } = change;
    const next = {
      ...old,
      ...rest,
      ...(reply && {
        done: false,
        replies: [...(old?.replies ?? []), { by: "person", text: reply }],
      }),
    } as Comment;
    save(old ? all.map((x) => (x === old ? next : x)) : [...all, next]);
  };

  return async (request: Request): Promise<Response> => {
    const { pathname, hostname } = new URL(request.url);
    // 別のサイトのページから、手元のファイルを読み書きされないようにする
    if (
      !["localhost", "127.0.0.1", "[::1]"].includes(hostname) ||
      !["same-origin", null].includes(request.headers.get("sec-fetch-site"))
    )
      return new Response("Only available on this machine", { status: 403 });
    const asked = `${request.method} ${pathname.slice(PATH.length)}`;
    const js =
      asked === "GET /script.js"
        ? readFileSync(new URL("./script.js", import.meta.url), "utf8")
        : asked === "GET /tests.js"
          ? testCode()
          : null;
    if (js)
      return new Response(await js, {
        headers: { "content-type": "text/javascript; charset=utf-8" },
      });
    if (
      request.method === "POST" &&
      request.headers.get("content-type") !== "application/json"
    )
      return new Response("Send JSON", { status: 415 });
    try {
      if (asked === "POST /comment") put(await request.json());
      else if (asked !== "GET /design")
        return new Response("Not Found", { status: 404 });
    } catch (e) {
      return new Response(e instanceof Error ? e.message : String(e), {
        status: 400,
      });
    }
    return Response.json(
      { tests: version(), comments: comments(), docs: docs() } satisfies Design,
      { headers: { "cache-control": "no-store" } },
    );
  };
}
