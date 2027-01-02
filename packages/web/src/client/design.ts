import { featuresOf, flow, type Source, spec } from "./flows.ts";
import { PATH } from "./path.ts";
import { realFetch } from "./page.ts";
import { expect } from "./run.ts";
import type { Attachment, Change, Comment, Design, Feature } from "./types.ts";

declare global {
  interface Window {
    scryflowSpecs?: {
      sf: { spec: typeof spec; flow: typeof flow; expect: typeof expect };
      made?: Source[];
    };
  }
}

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

export class Files {
  features: Feature[] = [];
  comments: Comment[] = [];
  paths: string[] = [];
  include: string[] = [];
  wrong = "";
  #specs = "";
  readonly #changed: (fresh: boolean) => void;
  readonly ready: Promise<unknown>;
  constructor(changed: (fresh: boolean) => void) {
    this.#changed = changed;
    this.ready = this.#ask();
    setInterval(() => {
      if (!document.hidden) void this.#ask();
    }, 2000);
  }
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
  async read(path: string) {
    const answer = await realFetch(
      `${PATH}/file?${new URLSearchParams({ path })}`,
    ).catch(() => null);
    return answer?.ok ? answer.text() : null;
  }
  comment(change: Change) {
    return this.#ask("comment", change);
  }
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
