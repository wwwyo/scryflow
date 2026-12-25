import type { snapshot } from "rrweb-snapshot";

export type Html = NonNullable<ReturnType<typeof snapshot>>;

/** 要素の場所。shadow root をまたぐたびに1つ増える */
export type Path = readonly string[];

/** 画面でした操作1つ。label は押した物の名前 */
export type Step = { at: Path; label: string } & (
  | { kind: "click" }
  | { kind: "input"; value: string }
  | { kind: "key"; key: string; code: string; mods: { ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean } }
  /** 指している所。x・y は要素の中の割合 */
  | { kind: "point"; x: number; y: number }
);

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

export interface Shot { title: string; url: string; size: { w: number; h: number }; html: Html; look: string }

/** 残した状態1つ */
export interface Frame extends Take, Shot {
  id: string;
  /** どの状態の次か。step は操作して進んだ先、reply は同じ操作で返事だけを替えた物 */
  link: { from: string; label: string } & ({ kind: "step"; at?: Path } | { kind: "reply" }) | null;
  made: number;
}
