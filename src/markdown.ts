// 要件の Markdown を HTML にする。
const KINDS = [
  ["code", /^```/],
  ["heading", /^#{1,6}\s/],
  ["table", /^\s*\|/],
  ["quote", /^>/],
  ["ol", /^\d+[.)]\s/],
  ["ul", /^[-*]\s/],
] as const;
const kindOf = (line: string) =>
  KINDS.find(([, test]) => test.test(line))?.[0] ?? "p";
const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const inline = (text: string) =>
  escape(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(
      /\[([^\]]+)\]\((https?:[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener">$1</a>',
    );
/** 書式の印を外した、読める文 */
export const plain = (text: string) =>
  text
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\[([^\]]+)\]\((https?:[^\s)]+)\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
// 行の端が日本語なら、つなぐ時に空白を入れない
const join = (lines: string[]) =>
  lines
    .map((l) => l.trim())
    .reduce(
      (a, b) =>
        a + (/[\x21-\x7e]$/.test(a) && /^[\x21-\x7e]/.test(b) ? " " : "") + b,
      "",
    );
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => inline(c.trim()));

/** ``` で始まるコードの終わりか。中に短い ``` があっても、始めと同じ長さが来るまでは中身 */
const closes = (opening: string) => {
  const ticks = opening.match(/^`+/)?.[0].length ?? 0;
  return (line: string) => (line.match(/^(`+)\s*$/)?.[1]?.length ?? 0) >= ticks;
};
export const markdown = (text: string): string[] => {
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  while (lines.length) {
    const line = lines[0] ?? "";
    if (!line.trim()) {
      lines.shift();
      continue;
    }
    const kind = kindOf(line);
    const take = (more: (line: string) => boolean) => {
      const got = lines.splice(0, 1);
      while (lines[0] !== undefined && more(lines[0]))
        got.push(...lines.splice(0, 1));
      return got;
    };
    const same = (l: string) => l.trim() !== "" && kindOf(l) === kind;
    if (kind === "code") {
      const end = closes(line);
      const body = take((l) => !end(l)).slice(1);
      lines.shift();
      out.push(`<pre>${escape(body.join("\n"))}</pre>`);
    } else if (kind === "heading") {
      lines.shift();
      out.push(`<h3>${inline(line.replace(/^#+\s+/, "").trim())}</h3>`);
    } else if (kind === "table") {
      const [head = [], ...rows] = take(same)
        .filter((l) => !/^[\s|:-]+$/.test(l))
        .map(cells);
      out.push(
        `<table><tr>${head.map((c) => `<th>${c}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`,
      );
    } else if (kind === "quote") {
      out.push(
        `<blockquote>${inline(join(take(same).map((l) => l.replace(/^>\s?/, ""))))}</blockquote>`,
      );
    } else if (kind === "p") {
      out.push(`<p>${inline(join(take(same)))}</p>`);
    } else {
      const mark = kind === "ol" ? /^\d+[.)]\s/ : /^[-*]\s/;
      const items: string[][] = [];
      for (const l of take((l) => same(l) || /^\s+\S/.test(l))) {
        if (mark.test(l)) items.push([l.replace(mark, "")]);
        else items.at(-1)?.push(l.replace(/^\s+([-*]|\d+[.)])\s/, "• "));
      }
      out.push(
        `<${kind}>${items
          .map((item) => `<li>${inline(join(item))}</li>`)
          .join("")}</${kind}>`,
      );
    }
  }
  return out;
};
