import { setTimeout as sleep } from "node:timers/promises";
import { openTab, type Tab } from "./chrome.ts";
import { Misuse, Refusal } from "./fail.ts";
import {
  isSize,
  SIZES,
  THEMES,
  type FlowResult,
  type Kit,
  type Look,
} from "./kit.ts";
import { PATH } from "./path.ts";
import { namesOf } from "./ref.ts";

const oneOf = <T extends string>(
  flag: string,
  all: readonly T[],
  given: string,
): T => {
  const found = all.find((x) => x === given);
  if (found) return found;
  throw new Misuse(`--${flag} is one of ${all.join(", ")}, not ${given}`);
};

function sizeOf(given: string): Look["size"] {
  if (isSize(given)) return given;
  throw new Misuse(
    `--size is one of ${SIZES.join(", ")} or <width>x<height>, not ${given}`,
  );
}

function originOf(url: string | undefined, command: string): string {
  const usage = `${command} --url http://localhost:5173`;
  if (!url) throw new Misuse(`Missing --url: ${usage}`);
  if (!URL.canParse(url)) throw new Misuse(`--url isn’t a URL: ${usage}`);
  return new URL(url).origin;
}

type Call = <K extends keyof Kit>(
  name: K,
  ...args: Parameters<Kit[K]>
) => Promise<Awaited<ReturnType<Kit[K]>>>;
/** scryflow の頁が、呼べるようになるまで待つ */
async function kitIn(tab: Tab, origin: string): Promise<Call> {
  for (const end = Date.now() + 15_000; Date.now() < end; await sleep(100)) {
    const ready = await tab
      .evaluate<boolean>("Boolean(window.scryflowKit)")
      .catch(() => false);
    if (ready)
      return (name, ...args) =>
        tab.evaluate(
          `scryflowKit.${name}(${args.map((x) => JSON.stringify(x)).join()})`,
        );
  }
  throw new Refusal(
    `scryflow didn’t load at ${origin}. Is the scryflow plugin in the Vite config?`,
  );
}
export interface LookOptions {
  url?: string | undefined;
  size?: string | undefined;
  theme?: string | undefined;
}
export const lookOf = (opt: LookOptions, by: Partial<Look> = {}): Look => ({
  size: sizeOf(opt.size ?? by.size ?? "desktop"),
  theme: oneOf("theme", THEMES, opt.theme ?? by.theme ?? "light"),
});
/** 動いているアプリを Chrome で開き、頁の中の口を渡す。済んだら Chrome を閉じる */
export async function withKit<T>(
  url: string | undefined,
  command: string,
  use: (kit: Call, tab: Tab) => Promise<T>,
): Promise<T> {
  const origin = originOf(url, command);
  const answers = await fetch(`${origin}${PATH}/design`).then(
    ({ ok }) => ok,
    () => false,
  );
  if (!answers)
    throw new Refusal(
      `Nothing with scryflow answers at ${origin}. Start the dev server, then run this again`,
    );
  const tab = await openTab(`${origin}${PATH}/cli`);
  try {
    return await use(await kitIn(tab, origin), tab);
  } finally {
    await tab.close();
  }
}

export const indented = (text: string, by: string) => text.replace(/^/gm, by);
function shown({ ref, status, screens }: FlowResult): string {
  const count = (of: string, unit = of) => {
    const n = screens.filter((x) => x.status === of).length;
    return n ? [`${n} ${unit}${unit === "screen" && n > 1 ? "s" : ""}`] : [];
  };
  if (status === "passed")
    return `✓ ${ref}  ${[...count("passed", "screen"), ...count("todo")].join(", ")}`;
  return [
    `✗ ${ref}`,
    ...screens.flatMap(({ ref: screen, why }) =>
      why === undefined
        ? []
        : indented(`${namesOf(screen).at(-1)}: ${why}`, "    "),
    ),
  ].join("\n");
}

/** 1つでも落ちたら false */
export async function run(
  refs: string[],
  opt: LookOptions & { json?: boolean | undefined },
): Promise<boolean> {
  const look = lookOf(opt);
  return withKit(opt.url, "run [<ref>...]", async (kit) => {
    const flows = await kit("flows");
    const under = (ref: string) =>
      flows.filter((x) => x.ref === ref || x.ref.startsWith(`${ref}/`));
    const unknown = refs.filter((ref) => !under(ref).length);
    if (unknown.length)
      throw new Refusal(
        `No flow ${unknown.join(", ")}. There are:\n${indented(flows.map((x) => x.ref).join("\n"), "  ")}`,
      );
    const asked = refs.length ? [...new Set(refs.flatMap(under))] : flows;
    const results: FlowResult[] = [];
    for (const { ref } of asked) results.push(await kit("run", ref, look));
    const failed = results.filter((x) => x.status === "failed").length;
    if (opt.json) console.log(JSON.stringify(results, null, 2));
    else
      console.log(
        [
          ...results.map(shown),
          `${failed} failed, ${results.length - failed} passed`,
        ].join("\n"),
      );
    return failed === 0;
  });
}
