import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { refOf } from "./ref.ts";

/** 画面の中の要素1つ */
export interface Spot {
  page: string;
  at: readonly string[];
  label: string;
}
/** 役割や見えている字での探し方。その画面で1つに決まる時だけ持つ */
export type Locator =
  | { by: "role"; role: string; name: string }
  | { by: "label" | "text" | "testid"; text: string };
/** コメントで指した要素。要件の文を指した時は at が空 */
export interface Pointed extends Spot {
  /** どの画面に付けたか。無くなっていれば、同じページの画面に出す */
  state: string | null;
  /** agent が探せるように、その要素の HTML の始め */
  html: string;
  locator?: Locator;
}
/** 中身は置き場の別の所にある */
export interface Attachment {
  id: string;
  name: string;
  type: string;
  size: number;
}
export interface Reply {
  id: string;
  userId?: string;
  by: "agent" | "person";
  createdAt: string;
  body: string;
  attachments: Attachment[];
}
/** 書いた時の条件 */
export interface Env {
  url: string;
  branch?: string;
  commit?: string;
  size?: string;
  theme?: string;
}
export interface Comment {
  id: string;
  userId?: string;
  createdAt: string;
  body: string;
  attachments: Attachment[];
  /** 付けた機能・フロー・画面。名前を / でつないだ物 */
  ref?: string;
  /** その ref を書いたファイル */
  file?: string;
  /** 図の余白に書いた時は空 */
  elements: Pointed[];
  env?: Env;
  resolved: boolean;
  replies: Reply[];
}
export type Written = Omit<Comment, "resolved" | "replies">;

export type Change =
  | { kind: "put"; comment: Written }
  | { kind: "reply"; id: string; reply: Reply }
  | { kind: "resolve"; id: string; resolved: boolean }
  | { kind: "gone"; id: string };

type Fields = Record<string, unknown>;
const isFields = (x: unknown): x is Fields =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const isText = (x: unknown): x is string => typeof x === "string";
const isTexts = (x: unknown): x is string[] =>
  Array.isArray(x) && x.every(isText);
const maybe = <T>(x: unknown, is: (x: unknown) => x is T): x is T | undefined =>
  x === undefined || is(x);
/** 1つでも形が違えば null */
const eachOf = <T>(x: unknown, of: (x: unknown) => T | null): T[] | null => {
  if (x === undefined) return [];
  if (!Array.isArray(x)) return null;
  const found = x.map(of).filter((each) => each !== null);
  return found.length === x.length ? found : null;
};

function locatorOf(x: unknown): Locator | null {
  if (!isFields(x)) return null;
  const { by, role, name, text } = x;
  if (by === "role")
    return isText(role) && isText(name) ? { by, role, name } : null;
  return (by === "label" || by === "text" || by === "testid") && isText(text)
    ? { by, text }
    : null;
}
function pointedOf(x: unknown): Pointed | null {
  if (!isFields(x)) return null;
  const { page, at, label, html, state } = x;
  const locator = x.locator === undefined ? undefined : locatorOf(x.locator);
  return isText(page) &&
    isTexts(at) &&
    isText(label) &&
    isText(html) &&
    (state === null || isText(state)) &&
    locator !== null
    ? { page, at, label, html, state, ...(locator && { locator }) }
    : null;
}
export const isAttachmentId = (x: unknown): x is string =>
  isText(x) && /^[\w-]{1,64}$/.test(x);
function attachmentOf(x: unknown): Attachment | null {
  if (!isFields(x)) return null;
  const { id, name, type, size } = x;
  return isAttachmentId(id) &&
    isText(name) &&
    isText(type) &&
    typeof size === "number"
    ? { id, name, type, size }
    : null;
}
function envOf(x: unknown): Env | null {
  if (!isFields(x)) return null;
  const { url, branch, commit, size, theme } = x;
  return isText(url) &&
    maybe(branch, isText) &&
    maybe(commit, isText) &&
    maybe(size, isText) &&
    maybe(theme, isText)
    ? {
        url,
        ...(branch && { branch }),
        ...(commit && { commit }),
        ...(size && { size }),
        ...(theme && { theme }),
      }
    : null;
}
function writtenOf(x: unknown): Written | null {
  if (!isFields(x)) return null;
  const { id, userId, createdAt, body, ref, file } = x;
  const elements = Array.isArray(x.elements)
    ? eachOf(x.elements, pointedOf)
    : null;
  const attachments = eachOf(x.attachments, attachmentOf);
  const env = x.env === undefined ? undefined : envOf(x.env);
  if (
    !isText(id) ||
    !maybe(userId, isText) ||
    !isText(createdAt) ||
    !isText(body) ||
    !elements ||
    !attachments ||
    !maybe(ref, isText) ||
    !maybe(file, isText) ||
    env === null
  )
    return null;
  return {
    id,
    ...(userId && { userId }),
    createdAt,
    body,
    attachments,
    ...(ref && { ref }),
    ...(file && { file }),
    elements,
    ...(env && { env }),
  };
}
function replyOf(x: unknown): Reply | null {
  if (!isFields(x)) return null;
  const { id, userId, by, body, createdAt } = x;
  const attachments = eachOf(x.attachments, attachmentOf);
  return isText(id) &&
    maybe(userId, isText) &&
    (by === "agent" || by === "person") &&
    isText(body) &&
    isText(createdAt) &&
    attachments
    ? { id, ...(userId && { userId }), by, createdAt, body, attachments }
    : null;
}
export function changeOf(x: unknown): Change | null {
  if (!isFields(x)) return null;
  if (x.kind === "put") {
    const comment = writtenOf(x.comment);
    return comment && { kind: "put", comment };
  }
  const { id } = x;
  if (!isText(id)) return null;
  if (x.kind === "reply") {
    const reply = replyOf(x.reply);
    return reply && { kind: "reply", id, reply };
  }
  if (x.kind === "resolve")
    return typeof x.resolved === "boolean"
      ? { kind: "resolve", id, resolved: x.resolved }
      : null;
  return x.kind === "gone" ? { kind: "gone", id } : null;
}

export function fold(changes: readonly Change[]): Comment[] {
  const all = new Map<string, Comment>();
  for (const change of changes) {
    if (change.kind === "put") {
      const { comment } = change;
      if (!all.has(comment.id))
        all.set(comment.id, { ...comment, resolved: false, replies: [] });
      continue;
    }
    const old = all.get(change.id);
    if (!old) continue;
    if (change.kind === "gone") all.delete(change.id);
    else if (change.kind === "resolve")
      all.set(change.id, { ...old, resolved: change.resolved });
    else if (!old.replies.some(({ id }) => id === change.reply.id)) {
      const reopens = change.reply.by === "person";
      all.set(change.id, {
        ...old,
        resolved: old.resolved && !reopens,
        replies: [...old.replies, change.reply],
      });
    }
  }
  return [...all.values()];
}

export interface CommentStore {
  list(): Promise<Comment[]>;
  apply(change: Change): Promise<void>;
  attach(name: string, type: string, bytes: Uint8Array): Promise<Attachment>;
  /** 添付の中身がある所 */
  fileOf(id: string): string;
}

const git = (root: string, ...args: string[]) => {
  const { status, stdout } = spawnSync("git", args, {
    cwd: root,
    encoding: "utf8",
  });
  return status === 0 ? stdout.trim() : undefined;
};
/** 手元には login が無いので、git に名乗っている名前 */
export const userOf = (root: string) =>
  git(root, "config", "user.name") || undefined;
export function checkoutOf(root: string): Pick<Env, "branch" | "commit"> {
  const branch = git(root, "rev-parse", "--abbrev-ref", "HEAD");
  const commit = git(root, "rev-parse", "--short", "HEAD");
  return {
    ...(branch && branch !== "HEAD" && { branch }),
    ...(commit && { commit }),
  };
}

function folderOf(root: string): string {
  const home =
    process.env.SCRYFLOW_HOME ?? join(homedir(), ".local/state/scryflow");
  const shared = git(
    root,
    "rev-parse",
    "--path-format=absolute",
    "--git-common-dir",
  );
  const named = (path: string, id: string) =>
    `${basename(path).replace(/[^\w.-]/g, "_")}-${createHash("sha1").update(id).digest("hex").slice(0, 12)}`;
  if (!shared) {
    const real = realpathSync(root);
    return join(home, named(real, real));
  }
  const inside = git(root, "rev-parse", "--show-prefix") ?? "";
  return join(home, named(dirname(shared), shared), inside);
}
const LOG = "comments.ndjson";
/** root より下で、コメントを持っている root。root からの相対 path */
export function rootsBelow(root: string): string[] {
  const folder = folderOf(root);
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((path) => basename(path) === LOG && dirname(path) !== ".")
    .map(dirname);
}

const append = (file: string, change: Change) => {
  mkdirSync(dirname(file), { recursive: true });
  // 途中で切れた行が前にあっても、続きにならないように行を改めてから足す
  appendFileSync(file, `\n${JSON.stringify(change)}\n`);
};
const changeIn = (line: string): Change | null => {
  try {
    return changeOf(JSON.parse(line));
  } catch {
    return null;
  }
};
const appended = (file: string): Change[] =>
  existsSync(file)
    ? readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line) => changeIn(line) ?? [])
    : [];

function adopt(root: string, file: string) {
  const kept = join(root, ".scryflow");
  const old = join(kept, "comments.json");
  if (!existsSync(old)) return;
  let saved: unknown;
  try {
    saved = JSON.parse(readFileSync(old, "utf8"));
  } catch {
    return;
  }
  for (const x of Array.isArray(saved) ? saved : []) {
    if (!isFields(x)) continue;
    const placesOfOneSpot = isFields(x.spot) && [
      { ...x.spot, state: x.state ?? null, html: x.html },
    ];
    const comment = writtenOf({
      id: x.id,
      createdAt: x.made,
      body: x.text,
      ...(isTexts(x.screen) && { ref: refOf(x.screen) }),
      file: x.file,
      elements: placesOfOneSpot || x.places,
    });
    if (!comment) continue;
    append(file, { kind: "put", comment });
    const replies = Array.isArray(x.replies) ? x.replies : [];
    for (const [i, said] of replies.entries()) {
      const sameOnEveryAdoption = `${comment.id}-${i}`;
      const reply = replyOf({
        createdAt: comment.createdAt,
        ...(isFields(said) && { by: said.by, body: said.text }),
        id: sameOnEveryAdoption,
      });
      if (reply) append(file, { kind: "reply", id: comment.id, reply });
    }
    if (x.done === true)
      append(file, { kind: "resolve", id: comment.id, resolved: true });
  }
  rmSync(old, { force: true });
  const ignore = join(kept, ".gitignore");
  try {
    if (existsSync(ignore) && readFileSync(ignore, "utf8") === "*\n")
      rmSync(ignore, { force: true });
    if (!readdirSync(kept).length) rmdirSync(kept);
  } catch {
    // 同時に取り込んだ別の process が、先に片付けた
  }
}

export function openStore(root: string): CommentStore {
  const folder = folderOf(root);
  const file = join(folder, LOG);
  const fileOf = (id: string) => join(folder, "files", id);
  // 置き場に書けない時に、開くだけで落ちないよう、使う時に取り込む
  const adopted = () => adopt(root, file);
  return {
    list: async () => (adopted(), fold(appended(file))),
    apply: async (change) => (adopted(), append(file, change)),
    attach: async (name, type, bytes) => {
      const id = randomUUID();
      mkdirSync(dirname(fileOf(id)), { recursive: true });
      writeFileSync(fileOf(id), bytes);
      return { id, name, type, size: bytes.byteLength };
    },
    fileOf,
  };
}
