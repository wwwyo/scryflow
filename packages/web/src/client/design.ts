import { featuresOf, flow, type Source, spec } from "./flows.ts";
import { PATH } from "./path.ts";
import { realFetch } from "./page.ts";
import { expect } from "./run.ts";
import type { Attachment, Change, Comment, Design, Feature } from "./types.ts";

declare global {
  interface Window {
    scryflowSpecs?: {
      sf: { spec: typeof spec; flow: typeof flow; expect: typeof expect };
      /** 読み終えると、script がここに入れる */
      made?: Source[];
    };
  }
}

/** フローのファイルを読み込んで、機能とフローにする */
export async function loaded(version: string): Promise<Feature[]> {
  const specs: Window["scryflowSpecs"] = { sf: { spec, flow, expect } };
  window.scryflowSpecs = specs;
  const script = Object.assign(document.createElement("script"), {
    src: `${PATH}/specs.js?${version}`,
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
  delete window.scryflowSpecs;
  if (why !== undefined) throw new Error(why);
  if (!specs.made) throw new Error("Couldn’t read the specs");
  return featuresOf(specs.made);
}

/** フローとコメントを server とそろえる。agent がファイルを直した時も、少し待てば出る */
export class Files {
  features: Feature[] = [];
  comments: Comment[] = [];
  /** フローのファイルと、そこから import した Markdown */
  paths: string[] = [];
  include: string[] = [];
  /** フローのファイルが読めない理由。その間は、前に読めた物を出す */
  wrong = "";
  #specs = "";
  /** fresh は、フローのファイルが替わった時 */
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
    const { specs, files, include, comments }: Design = await answer.json();
    const fresh = specs !== this.#specs;
    if (fresh) {
      this.#specs = specs;
      this.paths = files;
      this.include = include;
      try {
        this.features = await loaded(specs);
        this.wrong = "";
      } catch (e) {
        this.wrong = e instanceof Error ? e.message : String(e);
      }
    }
    if (!fresh && JSON.stringify(comments) === JSON.stringify(this.comments))
      return null;
    this.comments = comments;
    this.#changed(fresh);
    return null;
  }
  /** ファイルの中身。無くなっていれば null */
  async read(path: string) {
    const answer = await realFetch(
      `${PATH}/file?${new URLSearchParams({ path })}`,
    ).catch(() => null);
    return answer?.ok ? answer.text() : null;
  }
  comment(change: Change) {
    return this.#ask("comment", change);
  }
  /** 置けなければ null */
  async attach(file: File): Promise<Attachment | null> {
    const answer = await realFetch(
      `${PATH}/attachment?${new URLSearchParams({ name: file.name })}`,
      {
        method: "POST",
        headers: { "content-type": file.type || "application/octet-stream" },
        body: file,
      },
    ).catch(() => null);
    return answer?.ok ? answer.json() : null;
  }
}
