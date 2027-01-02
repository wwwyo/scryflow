import { type Paper, paperOf } from "./flows.ts";
import { escape, markdown } from "./markdown.ts";
import { Icon } from "./react.tsx";
import type { Said } from "./spec.ts";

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
