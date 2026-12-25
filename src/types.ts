import type { snapshot } from "rrweb-snapshot";
import type { Grid } from "./grid.ts";

export type Html = NonNullable<ReturnType<typeof snapshot>>;

/** 要素の場所。shadow root をまたぐたびに1つ増える */
export type Path = readonly string[];

/** 画面でする操作1つ。label は押す物の名前で、流す時に要素が合っているかも確かめる */
export type Step = { at: Path; label: string } & (
  | { kind: "click" }
  | { kind: "input"; value: string }
  | { kind: "key"; key: string; code: string; mods: { ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean } }
  /** ブラウザの戻る・進む */
  | { kind: "history"; by: number }
  /** まだ画面に無い操作。言葉だけで書く */
  | { kind: "todo" }
);

/** その画面で見えているはずの要素。text があれば、その字が出ていることも確かめる */
export interface Check { at: Path; label: string; text?: string }
/** 返事を替えて試す。中身は残さず、流す時に本物の返事から作る */
export interface Swap { method: string; path: string; make: "empty" | "error" | "none" }

/** ユーザーフロー1つ。書いた順にそのまま流せる */
export interface Flow {
  name: string;
  /** 開くページか、分けた元。after は、元のフローの操作をいくつした後か */
  start: { open: string } | { from: string; after: number };
  swap?: Swap;
  /** 始まりの画面で確かめること */
  sees?: Check[];
  steps: (Step & { sees?: Check[] })[];
}
/** 機能1つ。design/flows/<id>.json がそのまま入る */
export interface Feature { id: string; title: string; flows: Flow[] }
export interface Design { features: Feature[]; comments: Comment[] }

/** フローを流した結果 */
export interface Verdict {
  /** 機能とフローの名前 */
  id: string;
  made: number;
  /** 流した時の中身。書き換わっていたら流し直す */
  of: string;
  /** 枠の番号ごとの、だめだった理由 */
  wrong: Record<number, string>;
  /** 最後まで行かずに止まった所 */
  stopped?: { at: number; why: string; todo: boolean };
}

export type Reply =
  | { kind: "response"; status: number; statusText: string; headers: [string, string][]; body: Blob }
  | { kind: "failed" }
  /** まだ届いていない */
  | { kind: "waiting" };

export interface Exchange { method: string; url: string; body: string; reply: Reply }

type Entries = Record<string, string>;
export interface Storages { local: Entries; session: Entries }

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

/** 記録した状態の、一覧と図の形を決めるのに要る所 */
export interface State {
  id: string;
  made: number;
  title: string;
  /** pathname */
  page: string;
  size: { w: number; h: number };
  grid: Grid;
  /** どの状態の次か。フローの枠では null で、並びはフローから決まる。step は操作して進んだ先、reply は同じ操作で返事だけを替えた物 */
  link: { from: string } & ({ kind: "step"; steps: Step[] } | { kind: "reply"; label: string; swap: Swap | null }) | null;
}
export interface Frame extends State, Take { html: Html }

/** 画面の中の要素1つ */
export interface Spot { page: string; at: Path; label: string }

/** コメントを付けた所 */
export interface Place extends Spot {
  /** どの状態に付けたか。記録が消えていれば、同じ画面に出す */
  state: string | null;
  /** agent が探せるように、その要素の HTML の始め */
  html: string;
}
export interface Comment {
  id: string;
  made: string;
  text: string;
  /** 1つ以上 */
  places: Place[];
  /** そこまでの操作 */
  steps: string[];
  done?: boolean;
  replies?: { by: "agent" | "person"; text: string }[];
}
/** 送る変更。id 以外は変える所だけ */
export type CommentChange = { id: string } & (Partial<Omit<Comment, "id" | "replies">> & { reply?: string } | { gone: true });
