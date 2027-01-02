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
import { PATH } from "../client/path.ts";
import type {
  Comment,
  CommentChange,
  Design,
  Place,
  Spot,
} from "../client/types.ts";

export { PATH } from "../client/path.ts";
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
  return first.output[0];
}
const stamp = (text: string) =>
  createHash("sha1").update(text).digest("hex").slice(0, 12);

const [ENTRY, API] = ["scryflow:specs", "scryflow:api"];
/** フローを全部読む script。`scryflow` は、俯瞰の中の物につなぐ */
const specScript = (
  root: string,
  flows: string[],
  opened: (id: string) => void,
) => {
  const q = JSON.stringify;
  const entry = [
    ...flows.map(
      (path, i) => `import * as file${i} from ${q(join(root, path))};`,
    ),
    `window.scryflowSpecs.made = [${flows.map((path, i) => `{ path: ${q(path)}, of: ${q(stamp(readFileSync(join(root, path), "utf8")))}, made: file${i} }`).join()}];`,
  ].join("\n");
  return script(ENTRY, false, [
    {
      name: "scryflow:specs",
      enforce: "pre",
      // vite は入口の名前を絶対 path に直してから渡す
      resolveId: (id) =>
        id.endsWith(ENTRY) ? ENTRY : id === "scryflow" ? API : undefined,
      load: (id) => {
        if (id === ENTRY) return entry;
        if (id === API) return "export const { sf } = window.scryflowSpecs;";
        opened(id);
        return id.endsWith(".md")
          ? `export default ${q({ path: relative(root, id), text: readFileSync(id, "utf8") })};`
          : undefined;
      },
    },
  ]);
};

const read = <T>(file: string, none: T): T =>
  existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : none;

/** フローを探さないフォルダ。`.` で始まる物も見ない */
const SKIP = new Set(["node_modules", "dist"]);
function flowsIn(root: string, at = ""): string[] {
  return readdirSync(join(root, at), { withFileTypes: true })
    .flatMap((x) => {
      const path = at + x.name;
      if (x.isDirectory())
        return x.name.startsWith(".") || SKIP.has(x.name)
          ? []
          : flowsIn(root, `${path}/`);
      return x.isFile() && x.name.endsWith(".flow.ts") ? [path] : [];
    })
    .sort();
}
/** まとめた script */
interface Built {
  code: string;
  /** 画面に並べるファイル。フローと、import した Markdown */
  files: string[];
  /** 読んだファイルが変わったかを見る印と、そのファイル */
  of: string;
  read: string[];
}
/** PATH の下への依頼に答える */
export function scryflowServer(root: string) {
  let built: Promise<Built> | undefined;
  const kept = join(root, ".scryflow");
  const noted = join(kept, "comments.json");

  const seen = (path: string) => {
    const at = statSync(join(root, path), { throwIfNoEntry: false });
    return [path, at?.ctimeMs, at?.size].join();
  };
  const signed = (marks: string[]) => stamp(marks.sort().join("\n"));
  const make = async (flows: string[]): Promise<Built> => {
    try {
      // まとめている間に書き換わっても次に気づけるよう、読む前の印を取る
      const marks = new Map(flows.map((path) => [path, seen(path)]));
      const { code } = await specScript(root, flows, (id) => {
        const path = relative(root, id).replaceAll("\\", "/");
        if (!marks.has(path) && existsSync(join(root, path)))
          marks.set(path, seen(path));
      });
      const read = [...marks.keys()].sort();
      return {
        code,
        read,
        of: signed([...marks.values()]),
        files: read.filter((path) => /\.(md|flow\.ts)$/.test(path)),
      };
    } catch (e) {
      // 理由を画面に出せるように script で返す。足りないファイルが後で出来ることもあるので、次も試す
      const why = JSON.stringify(e instanceof Error ? e.message : String(e));
      return {
        code: `throw new Error(${why});`,
        read: flows,
        of: "",
        files: flows,
      };
    }
  };
  /** 読んだファイルかフローの数が変わっていたら、まとめ直す */
  const specs = async (): Promise<Built> => {
    const last = built;
    const old = await last;
    const flows = flowsIn(root);
    if (
      built === last &&
      (!old ||
        old.of !== signed([...new Set([...old.read, ...flows])].map(seen)))
    )
      built = make(flows);
    return built ?? make(flows);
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
          ? specs().then((x) => x.code)
          : null;
    if (js)
      return new Response(await js, {
        headers: { "content-type": "text/javascript; charset=utf-8" },
      });
    if (asked === "GET /file") {
      const { files } = await specs();
      const path = files.find((x) => x === searchParams.get("path"));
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
    const { code, files } = await specs();
    return Response.json(
      {
        specs: stamp(code),
        files,
        comments: comments(),
      } satisfies Design,
      { headers: { "cache-control": "no-store" } },
    );
  };
}
