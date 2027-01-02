// 左の欄に出す、機能の要件の紙と、画面とフローに付ける note。俯瞰の物は spec.ts。
import { type Paper, paperOf } from "./flows.ts";
import { escape, markdown } from "./markdown.ts";
import { Icon } from "./react.tsx";
import type { Said } from "./spec.ts";

/** 題と本文。コメントを付ける時に指す要素が替わらないよう、1つの HTML にして渡す */
const Prose = ({
  tag,
  title,
  text,
}: {
  tag: string;
  title?: string;
  text: string;
}) => (
  <div
    className="prose"
    dangerouslySetInnerHTML={{
      __html: `${title ? `<${tag}>${escape(title)}</${tag}>` : ""}${markdown(text).join("")}`,
    }}
  />
);

export const Sheet = ({ page }: { page: Paper }) => (
  <article className="page">
    <header className="file">
      <Icon name="text" />
      {page.name}
    </header>
    <Prose tag="h2" title={page.title} text={page.text} />
  </article>
);

export function Note({ said: { note, at } }: { said: Said }) {
  const page = paperOf(note, at);
  const title = note.name ?? page.title ?? (note.path && page.name);
  return (
    <div className={note.must ? "note must" : "note"}>
      {note.must ? <Icon name="check" /> : null}
      <Prose tag="h3" title={title || undefined} text={page.text} />
    </div>
  );
}
