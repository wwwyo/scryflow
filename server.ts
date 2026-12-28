// scryflow の script と、`*.flow.ts` をまとめた script を配り、コメントをファイルに残す。画面側の script は build.ts が隣に作る。
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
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
      lib: { entry, formats: ["iife"], name: "scryflow" },
    },
  });
  const [first] = [out].flat();
  if (!first || !("output" in first))
    throw new Error("scryflow failed to build");
  return first.output[0].code;
}
const stamp = (text: string) =>
  createHash("sha1").update(text).digest("hex").slice(0, 12);

const [ENTRY, API] = ["scryflow:specs", "scryflow:api"];
/** 要件とフローを全部読む script。`scryflow` は、俯瞰の中の物につなぐ */
const specScript = (root: string, files: string[]) => {
  const all = files.map((path, i) => ({ path, name: `file${i}` }));
  const [texts, flows] = [".md", ".flow.ts"].map((end) =>
    all.filter(({ path }) => path.endsWith(end)),
  ) as [typeof all, typeof all];
  const q = JSON.stringify;
  const entry = [
    ...all.map(
      ({ path, name }) => `import * as ${name} from ${q(join(root, path))};`,
    ),
    `const sources = [${flows.map(({ path, name }) => `{ path: ${q(path)}, of: ${q(stamp(readFileSync(join(root, path), "utf8")))}, made: ${name} }`).join()}];`,
    `const texts = [${texts.map(({ name }) => `${name}.default`).join()}];`,
    "window.scryflowSpecs.made = { sources, texts };",
  ].join("\n");
  return script(ENTRY, false, [
    {
      name: "scryflow:specs",
      enforce: "pre",
      // vite は入口の名前を絶対 path に直してから渡す
      resolveId: (id) =>
        id.endsWith(ENTRY) ? ENTRY : id === "scryflow" ? API : undefined,
      load: (id) =>
        id === ENTRY
          ? entry
          : id === API
            ? "export const { sf } = window.scryflowSpecs;"
            : id.endsWith(".md")
              ? `export default ${q({ path: relative(root, id), text: readFileSync(id, "utf8") })};`
              : undefined,
    },
  ]);
};

const read = <T>(file: string, none: T): T =>
  existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : none;

export interface Options {
  /** `<機能>.md` と `<機能>.flow.ts` を置くフォルダ。無ければ `specs` */
  specs?: string;
}
/** PATH の下への依頼に答える */
export function scryflowServer(
  root: string,
  { specs = "specs" }: Options = {},
) {
  let built: { of: string; code: Promise<string> } | undefined;
  const kept = join(root, ".scryflow");
  const noted = join(kept, "comments.json");

  /** 隠しファイルを除いた全部 */
  const files = () =>
    !existsSync(join(root, specs))
      ? []
      : readdirSync(join(root, specs), { recursive: true, withFileTypes: true })
          .filter((x) => x.isFile())
          .map((x) =>
            relative(root, join(x.parentPath, x.name)).replaceAll("\\", "/"),
          )
          .filter((path) => !/(^|\/)\./.test(path))
          .sort();
  const version = (all: string[]) =>
    stamp(
      all
        .map((path) => {
          const { ctimeMs, size } = statSync(join(root, path));
          return [path, ctimeMs, size].join();
        })
        .join("\n"),
    );
  /** 読めない時も、理由を画面に出せるように script で返す */
  const specCode = () => {
    const all = files();
    const of = version(all);
    if (built?.of !== of)
      built = {
        of,
        code: specScript(
          root,
          all.filter((path) => /\.(md|flow\.ts)$/.test(path)),
        ).catch(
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
    const { pathname, hostname, searchParams } = new URL(request.url);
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
        : asked === "GET /specs.js"
          ? specCode()
          : null;
    if (js)
      return new Response(await js, {
        headers: { "content-type": "text/javascript; charset=utf-8" },
      });
    if (asked === "GET /file") {
      const path = files().find((x) => x === searchParams.get("path"));
      return path
        ? new Response(readFileSync(join(root, path), "utf8"), {
            headers: {
              "content-type": "text/plain; charset=utf-8",
              "cache-control": "no-store",
            },
          })
        : new Response("Not Found", { status: 404 });
    }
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
    const all = files();
    return Response.json(
      {
        specs: version(all),
        files: all,
        comments: comments(),
      } satisfies Design,
      { headers: { "cache-control": "no-store" } },
    );
  };
}
