import { el } from "./dom.ts";
import { type Paper, paperOf } from "./flows.ts";
import { escape, markdown } from "./markdown.ts";
import { button, iconOf } from "./ui.ts";
import type { Note } from "./types.ts";

export interface Said {
  note: Note;
  /** 書いてある所の名前 */
  at: string;
  /** 書いてある画面の id。フローに書いた物なら無い */
  screen?: string;
}
type Open = (page: Paper, node: Element) => void;

/** 題と本文の HTML。題は tag で包む */
export const proseOf = (
  tag: "h2" | "h3",
  title: string | undefined,
  text: string,
) =>
  `${title ? `<${tag}>${escape(title)}</${tag}>` : ""}${markdown(text).join("")}`;
export const titleOf = (note: Note, page: Paper) =>
  note.name ?? page.title ?? (note.path ? page.name : undefined);

function prose(html: string) {
  const made = el("div", { className: "prose" });
  made.innerHTML = html;
  return made;
}
/** 全体を押せるようにする。go には、載っている物を渡す */
function opener(name: string, go: (node: Element) => void) {
  const made = button({ className: "face", ariaLabel: name }, () => {
    if (made.parentElement) go(made.parentElement);
  });
  return made;
}

/** 俯瞰に出す、機能の要件の紙。open があれば、押して広げられる */
export function sheetOf(page: Paper, open?: Open) {
  const made = el(
    "article",
    { className: "page" },
    el("header", { className: "file" }, iconOf("text"), page.name),
    prose(proseOf("h2", page.title, page.text)),
  );
  if (open)
    made.append(opener(`Open ${page.name}`, (node) => open(page, node)));
  return made;
}

const isLong = ({ path, text }: Note) =>
  Boolean(path) || text.length > 160 || text.includes("\n\n");
/** 俯瞰に出す、画面とフローの note。長い物は始めだけを出し、押して広げる。mark は、指している間 true */
export function noteOf(
  { note, at }: Said,
  { open, mark }: { open?: Open; mark?: (on: boolean) => void } = {},
) {
  const page = paperOf(note, at);
  const long = open && isLong(note);
  const made = el("div", {
    className: ["note", note.must && "must", long && "long"]
      .filter(Boolean)
      .join(" "),
  });
  if (note.must) made.append(iconOf("check"));
  made.append(prose(proseOf("h3", titleOf(note, page), page.text)));
  if (long)
    made.append(opener(`Open ${page.name}`, (node) => open(page, node)));
  made.addEventListener("pointerenter", () => mark?.(true));
  made.addEventListener("pointerleave", () => mark?.(false));
  return made;
}
