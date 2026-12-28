import { collected, describe, file, test } from "./flows.ts";
import { PATH } from "./path.ts";
import { realFetch } from "./page.ts";
import { expect } from "./run.ts";
import type { Comment, CommentChange, Design, Feature } from "./types.ts";

declare global {
  interface Window {
    specflowTests?: {
      file: typeof file;
      describe: typeof describe;
      test: typeof test;
      expect: typeof expect;
    };
  }
}

/** テストのファイルを読み込んで、機能とフローにする */
async function loaded(version: string): Promise<Feature[]> {
  window.specflowTests = { file, describe, test, expect };
  const script = Object.assign(document.createElement("script"), {
    src: `${PATH}/tests.js?${version}`,
  });
  let why: string | undefined;
  const upset = (e: ErrorEvent) => {
    if (e.filename !== script.src) return;
    why = e.message.replace(/^Uncaught Error: /, "");
    e.stopImmediatePropagation();
    e.preventDefault();
  };
  window.addEventListener("error", upset, true);
  await new Promise((done) => {
    script.onload = script.onerror = done;
    document.documentElement.append(script);
  });
  window.removeEventListener("error", upset, true);
  script.remove();
  delete window.specflowTests;
  const features = collected();
  if (why !== undefined) throw new Error(why);
  return features;
}

/** フローとコメントを server とそろえる。agent がファイルを直した時も、少し待てば出る */
export class Files {
  features: Feature[] = [];
  comments: Comment[] = [];
  docs: Design["docs"] = {};
  /** テストのファイルが読めない理由。その間は、前に読めた物を出す */
  wrong = "";
  #tests = "";
  /** fresh は、テストのファイルが替わった時 */
  readonly #changed: (fresh: boolean) => void;
  /** 始めの1回を読み終えた */
  readonly ready: Promise<unknown>;
  constructor(changed: (fresh: boolean) => void) {
    this.#changed = changed;
    this.ready = this.#ask();
    setInterval(() => {
      if (!document.hidden) void this.#ask();
    }, 2000);
  }
  /** できなければ、その理由を返す */
  async #ask(to = "design", body?: unknown): Promise<string | null> {
    const answer = await realFetch(
      `${PATH}/${to}`,
      body
        ? {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }
        : {},
    ).catch(() => null);
    if (!answer?.ok)
      return (
        (await answer?.text()) || "Couldn’t save. Is the dev server running?"
      );
    const { tests, comments, docs }: Design = await answer.json();
    const fresh = tests !== this.#tests;
    if (fresh) {
      this.#tests = tests;
      try {
        this.features = await loaded(tests);
        this.wrong = "";
      } catch (e) {
        this.wrong = e instanceof Error ? e.message : String(e);
      }
    }
    if (
      !fresh &&
      JSON.stringify([comments, docs]) ===
        JSON.stringify([this.comments, this.docs])
    )
      return null;
    this.comments = comments;
    this.docs = docs;
    this.#changed(fresh);
    return null;
  }
  comment(change: CommentChange) {
    return this.#ask("comment", change);
  }
}
