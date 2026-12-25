// `vite` と `vite preview` が返す HTML に debug mode を足す。server の hook しか持たないので、build した物には入らない。
import type { IncomingMessage, OutgoingHttpHeader, OutgoingHttpHeaders, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { build, type Connect, type Plugin } from "vite";

export const PATH = "/__debug-mode.js";
export const inject = (html: string) => html.replace(/<head[^>]*>/i, (head) => `${head}<script src="${PATH}"></script>`);

/** アプリの script より先に動かすため、1つの classic script にまとめる */
export async function script() {
  const out = await build({
    configFile: false,
    logLevel: "warn",
    build: { write: false, lib: { entry: fileURLToPath(new URL("./src/main.ts", import.meta.url)), formats: ["iife"], name: "debugMode" } },
  });
  const [first] = [out].flat();
  if (!first || !("output" in first)) throw new Error("debug mode の build に失敗しました");
  return first.output[0].code;
}

function serve(use: Connect.Server["use"]) {
  let code: Promise<string> | undefined;
  use((req: IncomingMessage, res: ServerResponse, next: Connect.NextFunction) => {
    if (req.url?.split("?")[0] === PATH) {
      (code ??= script()).then((js) => res.setHeader("Content-Type", "text/javascript; charset=utf-8").end(js), next);
      return;
    }
    if (req.headers["sec-fetch-dest"] === "document") rewrite(res);
    next();
  });
}

/** 応答が HTML なら、全部届いてから script を足して返す */
function rewrite(res: ServerResponse) {
  const { write, end, writeHead } = res;
  const chunks: Buffer[] = [];
  const take = (chunk: unknown, encoding: unknown) => {
    if (typeof chunk === "string") chunks.push(Buffer.from(chunk, typeof encoding === "string" ? (encoding as BufferEncoding) : "utf8"));
    else if (chunk instanceof Uint8Array) chunks.push(Buffer.from(chunk));
  };
  const headed: Parameters<typeof writeHead>[] = [];
  Object.assign(res, {
    writeHead: (...args: Parameters<typeof writeHead>) => (headed.push(args), res),
    write: (chunk: unknown, encoding: unknown) => (take(chunk, encoding), true),
    end: (chunk: unknown, encoding: unknown) => {
      take(chunk, encoding);
      Object.assign(res, { write, end, writeHead });
      const head = headed[0];
      if (head) {
        const headers: OutgoingHttpHeaders | OutgoingHttpHeader[] = head.filter((x) => typeof x === "object").at(-1) ?? {};
        res.statusCode = head[0];
        if (Array.isArray(headers)) for (let i = 0; i < headers.length; i += 2) res.appendHeader(String(headers[i]), String(headers[i + 1]));
        else for (const [k, v] of Object.entries(headers)) if (v !== undefined) res.setHeader(k, v);
      }
      const body = Buffer.concat(chunks);
      const html = String(res.getHeader("content-type")).includes("text/html") && !res.getHeader("content-encoding");
      const sent = html ? Buffer.from(inject(body.toString())) : body;
      if (html) res.setHeader("content-length", sent.length);
      return res.end(sent);
    },
  });
}

export const debugMode = (): Plugin => ({
  name: "debug-mode",
  configureServer: ({ middlewares }) => serve(middlewares.use.bind(middlewares)),
  configurePreviewServer: ({ middlewares }) => serve(middlewares.use.bind(middlewares)),
});
