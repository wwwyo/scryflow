// 言葉で足したフローと画面を、`describe` と `test.todo` としてテストのファイルに書く。中身の操作と確認は、後から agent が書く。
import { parseAst } from "vite";
import type { Plan } from "./src/types.ts";

interface Node { type: string; start: number; end: number; [key: string]: unknown }
interface Call { node: Node; name: string; title: string; body: Node | null }

/** 並んだ文のうち、describe と test の呼び出し */
function calls(statements: Node[]): Call[] {
  return statements.flatMap((node) => {
    const call = node.expression as (Node & { callee: Node & { name?: string; object?: { name?: string } }; arguments: Node[] }) | undefined;
    if (call?.type !== "CallExpression") return [];
    const [title, ...rest] = call.arguments;
    const name = call.callee.name ?? call.callee.object?.name;
    if (!name || typeof title?.value !== "string") return [];
    const body = (rest.at(-1)?.body ?? null) as Node | null;
    return [{ node, name, title: title.value, body }];
  });
}
const inside = (body: Node | null) => (body?.body ?? []) as Node[];

const flow = (name: string, screen: string) => `describe(${JSON.stringify(name)}, () => {\n  test.todo(${JSON.stringify(screen)});\n});`;
const indented = (text: string, by: string) => text.replace(/^(?=.)/gm, by);

export function begun({ feature, name, screen }: Plan) {
  return `import { describe, expect, test } from "debug-mode/test";\n\ndescribe(${JSON.stringify(feature)}, () => {\n${indented(flow(name ?? "", screen), "  ")}\n});\n`;
}
export function added(code: string, { feature, path, after, name, screen }: Plan): string {
  let at: Call | undefined;
  let now = inside(parseAst(code, { lang: "ts" }) as unknown as Node);
  for (const title of [feature, ...path]) {
    at = calls(now).find((x) => x.name === "describe" && x.title === title);
    if (!at?.body) throw new Error(`「${title}」がテストのファイルに見つかりません`);
    now = inside(at.body);
  }
  if (!at?.body) throw new Error("足す先がありません");
  const indent = `${/[ \t]*$/.exec(code.slice(0, at.node.start))?.[0] ?? ""}  `;
  const next = name !== null && path.length ? calls(now).filter((x) => x.name === "test")[after] : undefined;
  // 分ける時は、元の画面と、そこから前に分けた物の後に置く
  const last = next ? now[now.indexOf(next.node) - 1] : now.at(-1);
  const text = indented(name === null ? `test.todo(${JSON.stringify(screen)});` : flow(name, screen), indent);
  const [head, tail] = last ? [code.slice(0, last.end), code.slice(last.end)] : [code.slice(0, at.body.start + 1), `\n${indent.slice(2)}${code.slice(at.body.end - 1)}`];
  return `${head}\n${text}${tail}`;
}
