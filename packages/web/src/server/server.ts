// scryflow の script と、フローをまとめた script を配り、コメントと添付を置き場に渡す。画面側の script は build.ts が隣に作る。
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  changeOf,
  checkoutOf,
  isAttachmentId,
  openStore,
  userOf,
  type Change,
} from "../../../cli/src/comments.ts";
import { specsIn, stamp } from "../bundle/specs.ts";
import { PATH } from "../client/path.ts";
import type { Design } from "../client/types.ts";

export { PATH } from "../client/path.ts";
export const inject = (html: string) =>
  html.replace(
    /<head[^>]*>/i,
    (head) => `${head}<script src="${PATH}/script.js"></script>`,
  );

export interface ServerOptions {
  include?: string | readonly string[];
}

/** PATH の下への依頼に答える */
export function scryflowServer(
  root: string,
  { include = "**/*.flow.ts" }: ServerOptions = {},
) {
  const globs = [include].flat();
  const specs = specsIn(resolve(root), globs);
  const store = openStore(root);
  /** 頁が名乗れない事は、ここで入れる */
  const fromPage = (change: Change): Change => {
    const userId = userOf(root);
    if (change.kind === "put") {
      const { userId: _, env, ...comment } = change.comment;
      return {
        kind: "put",
        comment: {
          ...comment,
          ...(userId && { userId }),
          ...(env && { env: { ...env, ...checkoutOf(root) } }),
        },
      };
    }
    if (change.kind === "reply") {
      const { userId: _, ...reply } = change.reply;
      return {
        ...change,
        reply: { ...reply, ...(userId && { userId }), by: "person" },
      };
    }
    return change;
  };
  let unreadable = false;
  /** 置き場が読めなくても、フローは出す */
  const comments = async () => {
    try {
      return await store.list();
    } catch (e) {
      if (!unreadable)
        console.error("[scryflow] Couldn’t read the comments.", e);
      unreadable = true;
      return [];
    }
  };
  const INLINE = ["image/png", "image/jpeg", "image/gif", "image/webp"];
  const LIMIT = 10 * 1024 * 1024;

  return async (request: Request): Promise<Response> => {
    const { pathname, hostname, searchParams } = new URL(request.url);
    const asked = `${request.method} ${pathname.slice(PATH.length)}`;
    const from = request.headers.get("sec-fetch-site");
    // CLI の Chrome が直に開く頁。何も読み書きしないので、address bar からも開ける
    const typed = asked === "GET /cli" && from === "none";
    // 別のサイトのページから、手元のファイルを読み書きされないようにする
    if (
      !["localhost", "127.0.0.1", "[::1]"].includes(hostname) ||
      !(typed || ["same-origin", null].includes(from))
    )
      return new Response("Only available on this machine", { status: 403 });
    if (asked === "GET /cli")
      return new Response(
        `<!doctype html><meta charset="utf-8"><title>scryflow</title><style>body{margin:0}iframe{display:block;border:0}</style><script src="${PATH}/script.js"></script>`,
        { headers: { "content-type": "text/html; charset=utf-8" } },
      );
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
    if (asked === "GET /attachment") {
      const id = searchParams.get("id");
      const file = isAttachmentId(id) ? store.fileOf(id) : "";
      if (!existsSync(file)) return new Response("Not Found", { status: 404 });
      const type = searchParams.get("type") ?? "";
      // 絵の他は頁として開かせない。アプリと同じ origin で script が動くので
      return new Response(readFileSync(file), {
        headers: INLINE.includes(type)
          ? { "content-type": type, "x-content-type-options": "nosniff" }
          : {
              "content-type": "application/octet-stream",
              "content-disposition": "attachment",
            },
      });
    }
    if (asked === "POST /attachment") {
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (bytes.byteLength > LIMIT)
        return new Response("Attach a file under 10 MB", { status: 413 });
      return Response.json(
        await store.attach(
          searchParams.get("name") ?? "file",
          request.headers.get("content-type") ?? "application/octet-stream",
          bytes,
        ),
      );
    }
    if (
      request.method === "POST" &&
      request.headers.get("content-type") !== "application/json"
    )
      return new Response("Send JSON", { status: 415 });
    if (asked === "POST /comment") {
      const sent: unknown = await request.json().catch(() => undefined);
      if (sent === undefined) return new Response("Send JSON", { status: 400 });
      const change = changeOf(sent);
      if (!change)
        return new Response("Not a change to a comment", { status: 400 });
      try {
        await store.apply(fromPage(change));
      } catch (e) {
        // 理由には手元の path が入るので、返事には入れない
        console.error("[scryflow] Couldn’t save the comment.", e);
        return new Response(
          "Couldn’t save the comment. The dev server’s log says why.",
          { status: 500 },
        );
      }
    } else if (asked !== "GET /design")
      return new Response("Not Found", { status: 404 });
    const { code, files } = await specs();
    return Response.json(
      {
        specs: stamp(code),
        files,
        include: globs,
        comments: await comments(),
      } satisfies Design,
      { headers: { "cache-control": "no-store" } },
    );
  };
}
