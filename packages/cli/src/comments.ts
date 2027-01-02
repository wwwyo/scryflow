import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  rmSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";

/** 画面の中の要素1つ */
export interface Spot {
  page: string;
  at: readonly string[];
  label: string;
}
/** コメントを付けた所 */
export interface Place extends Spot {
  /** どの画面に付けたか。無くなっていれば、同じページの画面に出す */
  state: string | null;
  /** agent が探せるように、その要素の HTML の始め */
  html: string;
}
export interface Reply {
  id: string;
  by: "agent" | "person";
  body: string;
  createdAt: string;
}
export interface Env {
  url: string;
  branch?: string;
  commit?: string;
}
export interface Comment {
  id: string;
  createdAt: string;
  body: string;
  /** 図の余白に書いた時は空 */
  places: Place[];
  /** 付けた画面。機能・フロー・画面の名前 */
  screen?: string[];
  /** その画面を書いたファイル */
  file?: string;
  look?: { size?: string; theme?: string };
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

function placeOf(x: unknown): Place | null {
  if (!isFields(x)) return null;
  const { page, at, label, html, state } = x;
  return isText(page) &&
    isTexts(at) &&
    isText(label) &&
    isText(html) &&
    (state === null || isText(state))
    ? { page, at, label, html, state }
    : null;
}
function lookOf(x: unknown): Comment["look"] | null {
  if (!isFields(x)) return null;
  const { size, theme } = x;
  return maybe(size, isText) && maybe(theme, isText)
    ? { ...(size && { size }), ...(theme && { theme }) }
    : null;
}
function envOf(x: unknown): Env | null {
  if (!isFields(x)) return null;
  const { url, branch, commit } = x;
  return isText(url) && maybe(branch, isText) && maybe(commit, isText)
    ? { url, ...(branch && { branch }), ...(commit && { commit }) }
    : null;
}
function writtenOf(x: unknown): Written | null {
  if (!isFields(x)) return null;
  const { id, createdAt, body, screen, file } = x;
  const places = Array.isArray(x.places) ? x.places.map(placeOf) : null;
  const look = x.look === undefined ? undefined : lookOf(x.look);
  const env = x.env === undefined ? undefined : envOf(x.env);
  if (
    !isText(id) ||
    !isText(createdAt) ||
    !isText(body) ||
    !places ||
    !maybe(screen, isTexts) ||
    !maybe(file, isText) ||
    look === null ||
    env === null
  )
    return null;
  const found = places.filter((place) => place !== null);
  if (found.length < places.length) return null;
  return {
    id,
    createdAt,
    body,
    places: found,
    ...(screen && { screen }),
    ...(file && { file }),
    ...(look && { look }),
    ...(env && { env }),
  };
}
function replyOf(x: unknown): Reply | null {
  if (!isFields(x)) return null;
  const { id, by, body, createdAt } = x;
  return isText(id) &&
    (by === "agent" || by === "person") &&
    isText(body) &&
    isText(createdAt)
    ? { id, by, body, createdAt }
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
}

const git = (root: string, ...args: string[]) => {
  const { status, stdout } = spawnSync("git", args, {
    cwd: root,
    encoding: "utf8",
  });
  return status === 0 ? stdout.trim() : undefined;
};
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
  const inside = git(root, "rev-parse", "--show-prefix") ?? "";
  const [named, id] = shared
    ? [dirname(shared), `${shared}\n${inside}`]
    : [realpathSync(root), realpathSync(root)];
  const stamp = createHash("sha1").update(id).digest("hex").slice(0, 12);
  return join(home, `${basename(named).replace(/[^\w.-]/g, "_")}-${stamp}`);
}

const append = (file: string, change: Change) => {
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(change)}\n`);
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
      ...x,
      createdAt: x.made,
      body: x.text,
      places: placesOfOneSpot || x.places,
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
  rmSync(old);
  const ignore = join(kept, ".gitignore");
  if (existsSync(ignore) && readFileSync(ignore, "utf8") === "*\n")
    rmSync(ignore);
  if (!readdirSync(kept).length) rmdirSync(kept);
}

export function openStore(root: string): CommentStore {
  const file = join(folderOf(root), "comments.ndjson");
  adopt(root, file);
  return {
    list: async () => fold(appended(file)),
    apply: async (change) => append(file, change),
  };
}
