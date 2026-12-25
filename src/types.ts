import type { snapshot } from "rrweb-snapshot";
import type { Grid } from "./grid.ts";

export type Html = NonNullable<ReturnType<typeof snapshot>>;

/** 要素の場所。shadow root をまたぐたびに1つ増える */
export type Path = readonly string[];

/** 画面でした操作1つ。label は押した物の名前 */
export type Step = { at: Path; label: string } & (
  | { kind: "click" }
  | { kind: "input"; value: string }
  | { kind: "key"; key: string; code: string; mods: { ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean } }
);
/** 線に添える操作。やり直しには使わない */
export type Did = Pick<Step, "label" | "at">;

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
  /** 直前の操作で、見えている範囲のどれだけが変わったか（0〜1） */
  change: number;
  /** どの状態の次か。step は操作して進んだ先、reply は同じ操作で返事だけを替えた物 */
  link: { from: string } & ({ kind: "step"; steps: Did[] } | { kind: "reply"; label: string }) | null;
}
export interface Frame extends State, Take { html: Html }

/** 画面の中の要素1つ */
export interface Spot { page: string; at: Path; label: string }

export interface Comment {
  id: string;
  made: string;
  text: string;
  /** どの状態に付けたか。記録が消えていれば、同じ画面に出す */
  state: string | null;
  spot: Spot;
  /** agent が探せるように、その要素の HTML の始め */
  html: string;
  /** そこまでの操作 */
  steps: string[];
  done?: boolean;
  replies?: { by: "agent" | "person"; text: string }[];
}
/** 送る変更。id 以外は変える所だけ */
export type CommentChange = { id: string } & (Partial<Omit<Comment, "id" | "replies">> & { reply?: string } | { gone: true });

export interface Feature {
  id: string;
  docs: { title: string; blocks: string[] }[];
  /** 要件の名前ごとの、つないだ要素 */
  links: Record<string, Spot[]>;
}
export interface Design { features: Feature[]; comments: Comment[] }
