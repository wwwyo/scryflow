// 右の欄に出すファイルの一覧と、選んだファイルの中身。見せ方は proto（wwwyo/skills）にそろえる。
import "@ui-sdk/web/tree";
import { html, nothing, type TemplateResult } from "lit";
import { branches, type Branch } from "./branches.ts";
import { prose } from "./spec.ts";
import { icon, scroll, tool, type IconName } from "./ui.ts";

const folders = (list: Branch[]): string[] =>
  list.flatMap(({ path, inside }) =>
    inside ? [path, ...folders(inside)] : [],
  );
const markOf = (name: string): IconName =>
  name.endsWith(".flow.ts") ? "flow" : name.endsWith(".md") ? "text" : "page";

export function tree(
  paths: string[],
  current: string | undefined,
  pick: (path: string) => void,
) {
  const list = branches(paths);
  const row = ({ name, path, inside }: Branch): TemplateResult =>
    html`<ui-tree-item value=${path}
      ><ui-tree-item-label
        >${
          inside
            ? html`<ui-tree-item-indicator
                >${icon("next")}</ui-tree-item-indicator
              >`
            : html`<i></i>`
        }${icon(inside ? "folder" : markOf(name))}<span
          >${name}</span
        ></ui-tree-item-label
      >${inside ? html`<ui-tree-group>${inside.map(row)}</ui-tree-group>` : nothing}</ui-tree-item
    >`;
  return html`<ui-tree
    aria-label="Files"
    mode="none"
    .current=${current}
    default-expanded=${folders(list).join(",")}
    @action=${(e: CustomEvent<{ value: string }>) => {
      if (!e.detail.value.endsWith("/")) pick(e.detail.value);
    }}
    >${list.map(row)}</ui-tree
  >`;
}

/** 広げて読む物。path が無ければ、フローに直接書いた要件 */
export interface Sheet {
  name: string;
  /** 文から分けた、始めの `# ` */
  title?: string;
  text: string;
  path?: string;
}
export const sheet = ({ name, title, path, text }: Sheet, close: () => void) =>
  html`<section class="sheet" aria-label=${name}>
    <header>
      ${tool("back", "Close", close, { key: "Esc", side: "bottom" })}
      <h2>${name}</h2>
    </header>
    ${scroll(
      name,
      !path || path.endsWith(".md")
        ? html`<article class="prose">
            ${prose(title ? `# ${title}\n${text}` : text)}
          </article>`
        : html`<pre>${text}</pre>`,
    )}
  </section>`;
