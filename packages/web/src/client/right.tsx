import { Glass } from "@scryflow/ui/glass";
import { Popover, PopoverContent, PopoverTrigger } from "@scryflow/ui/popover";
import { Radio, RadioGroup, RadioLabel } from "@scryflow/ui/radio";
import { ScrollArea } from "@scryflow/ui/scroll-area";
import { Toggle } from "@scryflow/ui/toggle";
import { Toolbar, ToolbarButton } from "@scryflow/ui/toolbar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@scryflow/ui/tooltip";
import {
  Tree,
  TreeGroup,
  TreeItem,
  TreeItemIndicator,
  TreeItemLabel,
} from "@scryflow/ui/tree";
import type { ComponentProps } from "react";
import { branches, type Branch } from "./branches.ts";
import { markdown } from "./markdown.ts";
import { Icon, Tool } from "./react.tsx";
import { SIZES } from "./settings.ts";
import type { Comment, SizeName, Theme } from "./types.ts";

const folders = (list: Branch[]): string[] =>
  list.flatMap(({ path, inside }) =>
    inside ? [path, ...folders(inside)] : [],
  );

function Branches({ list }: { list: Branch[] }) {
  return list.map(({ name, path, inside }) => (
    <TreeItem key={path} value={path}>
      <TreeItemLabel>
        {inside ? (
          <TreeItemIndicator>
            <Icon name="next" />
          </TreeItemIndicator>
        ) : (
          <i className="w-3.5 flex-none" />
        )}
        <span className="text-[var(--lq-text-dim)]">
          <Icon
            name={inside ? "folder" : name.endsWith(".md") ? "text" : "flow"}
          />
        </span>
        <span className="truncate">{name}</span>
      </TreeItemLabel>
      {inside ? (
        <TreeGroup>
          <Branches list={inside} />
        </TreeGroup>
      ) : null}
    </TreeItem>
  ));
}

/** 広げて読む物。path が無ければ、フローに直接書いた要件 */
export interface Sheet {
  name: string;
  title?: string;
  text: string;
  path?: string;
}

const SIDE = {
  role: "complementary",
  material: "frost",
  frost: 1,
  radius: 16,
  className: "side right open",
  contentClassName: "flex min-h-0 flex-1 flex-col",
} satisfies ComponentProps<typeof Glass>;

function Files({
  paths,
  current,
  pick,
}: {
  paths: string[];
  current?: string;
  pick: (path: string) => void;
}) {
  const list = branches(paths);
  return (
    <Glass {...SIDE} aria-label="Files">
      <h2 className="flex-none px-4 pt-3 pb-1 font-semibold">Files</h2>
      <ScrollArea label="Files" contentClassName="body">
        {paths.length ? (
          <Tree
            aria-label="Files"
            mode="none"
            current={current}
            defaultExpanded={folders(list)}
            onAction={(path) => {
              if (!path.endsWith("/")) pick(path);
            }}
          >
            <Branches list={list} />
          </Tree>
        ) : (
          <p className="quiet">No files yet</p>
        )}
      </ScrollArea>
    </Glass>
  );
}

function Comments({
  comments,
  read,
}: {
  comments: Comment[];
  read: (comment: Comment, row: DOMRect) => void;
}) {
  return (
    <Glass {...SIDE} aria-label="Comments">
      <ScrollArea label="Comments" contentClassName="body">
        <ol>
          {comments.map((note, i) => (
            <li key={note.id}>
              <button
                type="button"
                className={note.resolved ? "comment done" : "comment"}
                onClick={({ currentTarget }) =>
                  read(note, currentTarget.getBoundingClientRect())
                }
              >
                <i>{i + 1}</i>
                <span>
                  {note.body}
                  {note.replies.length ? (
                    <small>{note.replies.at(-1)?.body}</small>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </ScrollArea>
    </Glass>
  );
}

function Reading({
  sheet: { name, title, path, text },
  close,
}: {
  sheet: Sheet;
  close: () => void;
}) {
  return (
    <section className="sheet" aria-label={name}>
      <header>
        <Tool name="back" label="Close" hint="Esc" side="bottom" go={close} />
        <h2>{name}</h2>
      </header>
      <ScrollArea label={name}>
        {!path || path.endsWith(".md") ? (
          <article
            className="prose"
            dangerouslySetInnerHTML={{
              __html: markdown(title ? `# ${title}\n${text}` : text).join(""),
            }}
          />
        ) : (
          <pre>{text}</pre>
        )}
      </ScrollArea>
    </section>
  );
}

export interface Look {
  size: SizeName | null;
  theme: Theme | null;
}
const AUTO = "auto";
const AXES: {
  id: keyof Look;
  title: string;
  options: [value: string, title: string, width?: number][];
}[] = [
  {
    id: "size",
    title: "Screen size",
    options: [
      [AUTO, "Window"],
      ["phone", "Phone", SIZES.phone.w],
      ["tablet", "Tablet", SIZES.tablet.w],
      ["desktop", "Desktop", SIZES.desktop.w],
    ],
  },
  {
    id: "theme",
    title: "Theme",
    options: [
      [AUTO, "System"],
      ["light", "Light"],
      ["dark", "Dark"],
    ],
  },
];

type Turned = NonNullable<ComponentProps<typeof Popover>["onOpenChange"]>;

function Settings({
  look,
  pick,
  open,
  turned,
}: {
  look: Look;
  pick: (change: Partial<Look>) => void;
  open: boolean;
  turned: Turned;
}) {
  return (
    <Popover defaultOpen={open} onOpenChange={turned}>
      <PopoverTrigger
        render={
          <ToolbarButton aria-label="Settings">
            <Icon name="tune" />
          </ToolbarButton>
        }
      />
      <PopoverContent
        side="bottom"
        align="end"
        aria-label="Settings"
        contentClassName="grid min-w-44 gap-1 p-1"
      >
        {AXES.map(({ id, title, options }) => (
          <RadioGroup
            key={id}
            aria-label={title}
            className="gap-0 not-first:border-t not-first:border-[color-mix(in_srgb,var(--lq-text)_12%,transparent)] not-first:pt-1"
            value={look[id] ?? AUTO}
            onValueChange={(to) =>
              pick({ [id]: !to || to === AUTO ? null : to })
            }
          >
            {options.map(([value, name, width]) => (
              <RadioLabel
                key={value}
                className="min-h-8 gap-2 rounded-lg px-2 hover:bg-[color-mix(in_srgb,var(--lq-highlight)_45%,transparent)]"
              >
                <Radio value={value} />
                <span>{name}</span>
                {width ? (
                  <small className="ml-auto pl-3 text-[13px] text-[var(--lq-text-dim)] tabular-nums">
                    {width}
                  </small>
                ) : null}
              </RadioLabel>
            ))}
          </RadioGroup>
        ))}
      </PopoverContent>
    </Popover>
  );
}

export interface Right {
  comments: Comment[] | null;
  read: (comment: Comment, row: DOMRect) => void;
  files: { paths: string[]; pick: (path: string) => void } | null;
  reading: Sheet | null;
  shut: () => void;
  file: (on: boolean) => void;
  look: Look;
  change: (change: Partial<Look>) => void;
  setting: boolean;
  turned: Turned;
}

export function Right({
  comments,
  read,
  files,
  reading,
  shut,
  file,
  look,
  change,
  setting,
  turned,
}: Right) {
  return (
    <>
      {comments ? <Comments comments={comments} read={read} /> : null}
      {files ? <Files {...files} current={reading?.path} /> : null}
      {reading ? <Reading sheet={reading} close={shut} /> : null}
      <div className="corner top p-0">
        <Toolbar aria-label="View">
          <Tooltip>
            <TooltipTrigger
              render={
                <Toggle
                  aria-label="Files"
                  pressed={Boolean(files)}
                  onPressedChange={(on) => file(on)}
                >
                  <Icon name="folder" />
                </Toggle>
              }
            />
            <TooltipContent side="bottom">Files</TooltipContent>
          </Tooltip>
          <Settings look={look} pick={change} open={setting} turned={turned} />
        </Toolbar>
      </div>
    </>
  );
}
