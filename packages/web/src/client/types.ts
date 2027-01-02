import type { snapshot } from "rrweb-snapshot";
import type { Check, Fixtures } from "../../types/index.d.ts";
import type { Grid } from "./grid.ts";

export type { Fixtures } from "../../types/index.d.ts";

export type Html = NonNullable<ReturnType<typeof snapshot>>;

/** 要素の場所。shadow root をまたぐたびに1つ増える */
export type Path = readonly string[];

/** 画面でする操作1つ。label は押す物の名前で、やり直す時に要素が合っているかも確かめる */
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
  /** ブラウザの戻る・進む */
  | { kind: "history"; by: number }
);

/** 画面かフローに書いた事1つ */
export interface Note {
  text: string;
  /** 付けた名前 */
  name?: string;
  /** import した Markdown なら、その場所 */
  path?: string;
  /** 仕様か。違えば、ただの note */
  must: boolean;
  /** 仕様の確かめ方か、note を付ける要素 */
  check?: Check;
}
/** 画面1つ。act が null なら、まだ無い画面 */
export interface Screen {
  title: string;
  act: ((fixtures: Fixtures) => Promise<void>) | null;
  notes: Note[];
}
/** ユーザーフロー1つ */
export interface Flow {
  id: string;
  /** 書いてあるファイル */
  file: string;
  /** そのファイルが変わったかを見る印 */
  of: string;
  name: string;
  /** 分けた元からの名前 */
  path: string[];
  /** 分けた元と、そのいくつ目の画面の後か */
  from: { flow: Flow; after: number } | null;
  notes: Note[];
  screens: Screen[];
}
/** 機能1つ。`sf.spec` 1つ */
export interface Feature {
  id: string;
  /** 要件の Markdown */
  file: string;
  title: string;
  /** Markdown の、題名より後 */
  text: string;
  flows: Flow[];
}

/** フローを流した結果 */
export interface Verdict {
  /** フローの id */
  id: string;
  made: number;
  /** 流した時の中身。書き換わっていたら流し直す */
  of: string;
  /** 画面の番号ごとの、だめだった理由 */
  wrong: Record<number, string>;
}

/** 何をする所か。requirements は何を作るかを決め、tests はできているかを確かめる */
export type Mode = "requirements" | "tests";
export type Theme = "light" | "dark";
export type SizeName = "phone" | "tablet" | "desktop";

/** server が返す物。specs は、フローか、そこで読む物が変わると替わる */
export interface Design {
  specs: string;
  /** フローと、そこから import した Markdown の場所 */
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
  /** まだ届いていない */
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

/** ページを開いてから今までの、もう一度同じ画面にするのに要る物 */
export interface Take {
  /** 開いた時の URL */
  opened: string;
  /** 開いた時の保存領域 */
  storages: Storages;
  steps: Step[];
  exchanges: Exchange[];
  scroll: { at: Path; x: number; y: number }[];
}

/** 画面の中の所（px） */
export type Box = Readonly<Record<"x" | "y" | "width" | "height", number>>;
/** 流して写した画面1つ */
export interface Frame extends Take {
  id: string;
  made: number;
  title: string;
  /** pathname */
  page: string;
  size: { w: number; h: number };
  grid: Grid;
  html: Html;
  /** 前の画面で操作した所 */
  pressed: Path[];
  /** note が付いた要素。画面の notes と同じ順で、見つからなければ null */
  notes: ({ at: Path; box: Box } | null)[];
}

/** 画面の中の要素1つ */
export interface Spot {
  page: string;
  at: Path;
  label: string;
}

/** コメントを付けた所 */
export interface Place extends Spot {
  /** どの画面に付けたか。無くなっていれば、同じページの画面に出す */
  state: string | null;
  /** agent が探せるように、その要素の HTML の始め */
  html: string;
}
export interface Comment {
  id: string;
  made: string;
  text: string;
  /** 図の余白に書いた時は空 */
  places: Place[];
  /** 付けた画面。機能・フロー・画面の名前 */
  screen?: string[];
  /** その画面を書いたファイル */
  file?: string;
  done?: boolean;
  replies?: { by: "agent" | "person"; text: string }[];
}
/** 送る変更。id 以外は変える所だけ */
export type CommentChange = { id: string } & (
  | (Partial<Omit<Comment, "id" | "replies">> & { reply?: string })
  | { gone: true }
);
