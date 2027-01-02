// `vite` と `vite preview` が返す HTML に scryflow を足す。server の hook しか持たないので、build した物には入らない。
import type {
  IncomingMessage,
  OutgoingHttpHeader,
  OutgoingHttpHeaders,
  ServerResponse,
} from "node:http";
import { buffer } from "node:stream/consumers";
import type { Connect, Plugin } from "vite";
import {
  scryflowServer,
  inject,
  PATH,
  type ServerOptions,
} from "../server/server.ts";

function serve(
  use: Connect.Server["use"],
  root: string,
  options?: ServerOptions,
) {
  const answer = scryflowServer(root, options);
  use(
    (req: IncomingMessage, res: ServerResponse, next: Connect.NextFunction) => {
      if (req.url?.startsWith(`${PATH}/`)) {
        reply(req, res, answer).catch(next);
        return;
      }
      if (
        ["document", "iframe"].includes(String(req.headers["sec-fetch-dest"]))
      )
        rewrite(res);
      next();
    },
  );
}
async function reply(
  req: IncomingMessage,
  res: ServerResponse,
  answer: ReturnType<typeof scryflowServer>,
) {
  const { method = "GET", url = "/", headers } = req;
  const asked = new Request(`http://${headers.host}${url}`, {
    method,
    headers: ["content-type", "sec-fetch-site"].flatMap((name) =>
      typeof headers[name] === "string"
        ? [[name, headers[name]] as [string, string]]
        : [],
    ),
    ...(method === "POST" && { body: await buffer(req) }),
  });
  const said = await answer(asked);
  res
    .writeHead(said.status, Object.fromEntries(said.headers))
    .end(Buffer.from(await said.arrayBuffer()));
}

/** 応答が HTML なら、全部届いてから script を足して返す */
function rewrite(res: ServerResponse) {
  const { write, end, writeHead } = res;
  const chunks: Buffer[] = [];
  const take = (chunk: unknown, encoding: unknown) => {
    if (typeof chunk === "string")
      chunks.push(
        Buffer.from(
          chunk,
          typeof encoding === "string" ? (encoding as BufferEncoding) : "utf8",
        ),
      );
    else if (chunk instanceof Uint8Array) chunks.push(Buffer.from(chunk));
  };
  const headed: Parameters<typeof writeHead>[] = [];
  Object.assign(res, {
    writeHead: (...args: Parameters<typeof writeHead>) => (
      headed.push(args),
      res
    ),
    write: (chunk: unknown, encoding: unknown) => (take(chunk, encoding), true),
    end: (chunk: unknown, encoding: unknown) => {
      take(chunk, encoding);
      Object.assign(res, { write, end, writeHead });
      const head = headed[0];
      if (head) {
        const headers: OutgoingHttpHeaders | OutgoingHttpHeader[] =
          head.filter((x) => typeof x === "object").at(-1) ?? {};
        res.statusCode = head[0];
        if (Array.isArray(headers))
          for (let i = 0; i < headers.length; i += 2)
            res.appendHeader(String(headers[i]), String(headers[i + 1]));
        else
          for (const [k, v] of Object.entries(headers))
            if (v !== undefined) res.setHeader(k, v);
      }
      const body = Buffer.concat(chunks);
      const html =
        String(res.getHeader("content-type")).includes("text/html") &&
        !res.getHeader("content-encoding");
      const sent = html ? Buffer.from(inject(body.toString())) : body;
      if (html) res.setHeader("content-length", sent.length);
      return res.end(sent);
    },
  });
}

export const scryflow = (options?: ServerOptions): Plugin => ({
  name: "scryflow",
  configureServer: ({ middlewares, config }) =>
    serve(middlewares.use.bind(middlewares), config.root, options),
  configurePreviewServer: ({ middlewares, config }) =>
    serve(middlewares.use.bind(middlewares), config.root, options),
});
