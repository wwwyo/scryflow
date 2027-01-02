// root の下のフローのファイルを探して、1つの script にまとめる。
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { createFilter } from "vite";
import { script } from "./script.ts";

export const stamp = (text: string) =>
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

/** フローを探さないフォルダ。`.` で始まる物も見ない */
const SKIP = new Set(["node_modules", "dist"]);
function flowsIn(
  root: string,
  picked: (file: string) => boolean,
  at = "",
): string[] {
  return readdirSync(join(root, at), { withFileTypes: true })
    .flatMap((x) => {
      const path = at + x.name;
      if (x.isDirectory())
        return x.name.startsWith(".") || SKIP.has(x.name)
          ? []
          : flowsIn(root, picked, `${path}/`);
      return x.isFile() && picked(join(root, path)) ? [path] : [];
    })
    .sort();
}
/** まとめた script */
export interface Built {
  code: string;
  /** 画面に並べるファイル。フローと、import した Markdown */
  files: string[];
  /** 読んだファイルが変わったかを見る印と、そのファイル */
  of: string;
  read: string[];
}
/** root のフローをまとめた script を返す。読んだファイルかフローの数が変わっていたら、まとめ直す */
export function specsIn(
  root: string,
  include: readonly string[],
): () => Promise<Built> {
  let built: Promise<Built> | undefined;
  // glob が1つも無い時、createFilter は全部を選ぶ
  const picked = include.length
    ? createFilter(include, null, { resolve: root })
    : () => false;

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
        files: read.filter(
          (path) => path.endsWith(".md") || flows.includes(path),
        ),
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
  return async () => {
    const last = built;
    const old = await last;
    const flows = flowsIn(root, picked);
    if (
      built === last &&
      (!old ||
        old.of !== signed([...new Set([...old.read, ...flows])].map(seen)))
    )
      built = make(flows);
    return built ?? make(flows);
  };
}
