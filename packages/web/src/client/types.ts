import type { snapshot } from "rrweb-snapshot";
import type { Check, Fixtures } from "../../types/index.d.ts";
import type { Comment } from "../../../cli/src/comments.ts";
import type { Grid } from "./grid.ts";

export type {
  Attachment,
  Change,
  Comment,
  Locator,
  Pointed,
  Spot,
} from "../../../cli/src/comments.ts";

export type { Fixtures } from "../../types/index.d.ts";

export type Html = NonNullable<ReturnType<typeof snapshot>>;

export type Path = readonly string[];

export type Step = { at: Path; label: string } & (
  | { kind: "click" }
  | { kind: "input"; value: string }
  | {
      kind: "key";
      key: string;
      code: string;
      mods: {
        ctrlKey: boolean;
        metaKey: boolean;
        altKey: boolean;
        shiftKey: boolean;
      };
    }
  | { kind: "history"; by: number }
);

export interface Note {
  text: string;
  name?: string;
  path?: string;
  must: boolean;
  check?: Check;
}
export interface Screen {
  title: string;
  act: ((fixtures: Fixtures) => Promise<void>) | null;
  notes: Note[];
}
export interface Flow {
  id: string;
  file: string;
  of: string;
  name: string;
  path: string[];
  from: { flow: Flow; after: number } | null;
  notes: Note[];
  screens: Screen[];
}
export interface Feature {
  id: string;
  file: string;
  title: string;
  text: string;
  flows: Flow[];
}

export interface Verdict {
  id: string;
  made: number;
  of: string;
  wrong: Record<number, string>;
}

export type Mode = "requirements" | "tests";
export type Theme = "light" | "dark";
export type SizeName = "phone" | "tablet" | "desktop";

export interface Design {
  specs: string;
  files: string[];
  include: string[];
  comments: Comment[];
}
export type Reply =
  | {
      kind: "response";
      status: number;
      statusText: string;
      headers: [string, string][];
      body: Blob;
    }
  | { kind: "failed" }
  | { kind: "waiting" };

export interface Exchange {
  method: string;
  url: string;
  body: string;
  reply: Reply;
}

type Entries = Record<string, string>;
export interface Storages {
  local: Entries;
  session: Entries;
}

export interface Take {
  opened: string;
  storages: Storages;
  steps: Step[];
  exchanges: Exchange[];
  scroll: { at: Path; x: number; y: number }[];
}

export type Box = Readonly<Record<"x" | "y" | "width" | "height", number>>;
export interface Frame extends Take {
  id: string;
  made: number;
  title: string;
  page: string;
  size: { w: number; h: number };
  grid: Grid;
  html: Html;
  pressed: Path[];
  notes: ({ at: Path; box: Box } | null)[];
}
