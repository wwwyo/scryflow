// フローを、見えない iframe の中で始めから流す。step に渡す app・screen・browser と、`expect` もここにある。
import type {
  BrowserExpectation,
  LocatorExpectation,
  Browser as BrowserFixture,
  Fixtures,
  Locator as LocatorFixture,
  Route,
  TextMatch,
} from "../../types/index.d.ts";
import { el, sleep, textOf, words } from "./dom.ts";
import type { Scene } from "./flows.ts";
import type { Inside, Job, Seat } from "./inside.ts";
import { matches, ticked, written, type Query } from "./locate.ts";
import type { Frame, Path, Reply, Step, Verdict } from "./types.ts";

/** ページが移るのを待つ長さ */
const PATIENCE = 12_000;
/** 要素が出るのを待つ長さ。操作の後は画面が落ち着くまで待つので、短くてよい */
const WAIT = 1_000;

/** 確かめて違った時。操作はできるので、続きの画面も流す */
class Wrong extends Error {}

type Handler = Parameters<BrowserFixture["route"]>[1];
type Pattern = Parameters<BrowserFixture["route"]>[0];
const fits = (pattern: Pattern, method: string, url: string): boolean => {
  if (pattern instanceof RegExp) return pattern.test(url);
  if (typeof pattern === "object")
    return (
      pattern.method.toUpperCase() === method && fits(pattern.url, method, url)
    );
  const glob = pattern
    .replace(/[.+^${}()|[\]\\?]/g, "\\$&")
    .replace(/\*\*|\*/g, (x) => (x === "*" ? "[^/]*" : ".*"));
  return new RegExp(`^${glob}$`).test(
    pattern.startsWith("/") ? url.slice(new URL(url).origin.length) : url,
  );
};
async function answered(
  handler: Handler,
  request: Request,
  body: string,
  real: () => Promise<Response>,
): Promise<Reply | null> {
  let said: Reply | null | undefined;
  const route: Route = {
    request: {
      url: request.url,
      method: request.method,
      ...(body && { postData: body }),
    },
    fetch: real,
    fulfill: async ({
      status = 200,
      headers = {},
      contentType,
      json,
      body: text = "",
    }) => {
      const type =
        contentType ?? (json === undefined ? null : "application/json");
      said = {
        kind: "response",
        status,
        statusText: "",
        headers: [
          ...Object.entries(headers),
          ...(type ? [["content-type", type] as [string, string]] : []),
        ],
        body: new Blob([json === undefined ? text : JSON.stringify(json)]),
      };
    },
    continue: async () => {
      said = null;
    },
    abort: async () => {
      said = { kind: "failed" };
    },
  };
  await handler(route);
  if (said === undefined)
    throw new Error("browser.route must call fulfill, continue or abort");
  return said;
}

class Driver {
  /** この画面までに操作した所。前の画面の上に出す */
  pressed: Path[] = [];
  /** 確かめた要素。写す時に見える所へ動かす */
  looked?: Element;
  /** note が付いた要素 */
  notes: (Element | null)[] = [];
  page?: Inside;
  readonly #root: ParentNode & Node;
  readonly #routes: { pattern: Pattern; handler: Handler }[] = [];
  readonly #job: Job;
  readonly #size: Frame["size"];
  /** 次の操作をしてよくなるまで待つ */
  readonly #turn: () => Promise<void>;
  #seat?: Seat;

  constructor(
    root: ParentNode & Node,
    size: Frame["size"],
    writes: boolean,
    turn: () => Promise<void>,
  ) {
    this.#root = root;
    this.#size = size;
    this.#turn = turn;
    this.#job = {
      local: new Map(),
      session: new Map(),
      writes,
      answer: async (request, body, real) => {
        const route = this.#routes.findLast(({ pattern }) =>
          fits(pattern, request.method, request.url),
        );
        return route ? answered(route.handler, request, body, real) : null;
      },
    };
  }
  route(pattern: Pattern, handler: Handler) {
    this.#routes.push({ pattern, handler });
  }
  /** 開き直しても、保存領域は残る */
  async open(path: string) {
    await this.#turn();
    this.close();
    const seat: Seat = el("iframe", {
      className: "seat",
      tabIndex: -1,
      ariaHidden: "true",
    });
    seat.scryflowJob = this.#job;
    seat.style.width = `${this.#size.w}px`;
    seat.style.height = `${this.#size.h}px`;
    seat.src = path;
    this.#seat = seat;
    this.#job.page = undefined;
    this.#root.append(seat);
    this.pressed = [];
    this.page = await this.#settled();
    if (!this.page) throw new Error(`${path} didn’t open`);
  }
  close() {
    this.#seat?.remove();
  }
  get seat() {
    return this.#seat;
  }
  get here() {
    if (!this.page) throw new Error("Call app.open() first");
    return this.page;
  }
  get place() {
    return this.#seat?.contentWindow?.location;
  }
  get title() {
    return this.#seat?.contentDocument?.title ?? "";
  }

  /** ページが開くか、今のページで済むまで待つ */
  async #settled(
    old?: Inside,
    done = () => false,
  ): Promise<Inside | undefined> {
    const job = this.#job;
    for (
      const end = performance.now() + PATIENCE;
      performance.now() < end;
      await sleep(10)
    ) {
      if (job.page && job.page !== old) {
        if (job.page.ready) return job.page;
      } else if (old && done() && !old.leaving) return old;
    }
  }
  async act(step: Step) {
    await this.#turn();
    const page = this.here;
    let found: boolean | undefined;
    void page.act(step).then((x) => {
      found = x;
    });
    this.page = await this.#settled(page, () => found !== undefined);
    if (!this.page)
      throw new Error(`The page after “${step.label}” didn’t open`);
    if (this.page === page && !found)
      throw new Error(`“${step.label}” not found`);
    if (step.at.length) this.pressed.push(step.at);
  }
  /** 操作する要素。1つに決まるまで待つ */
  async one(query: Query) {
    let found: Element[];
    for (const end = performance.now() + WAIT; ; await sleep(20)) {
      found = this.here.all(query);
      const [node] = found;
      if (found.length === 1 && node?.checkVisibility()) return node;
      if (performance.now() > end)
        throw new Error(
          found.length > 1
            ? `${found.length} matches for ${written(query)}`
            : `${written(query)} ${found.length ? "is hidden" : "not found"}`,
        );
    }
  }
  async press(key: string, on?: Element) {
    const parts = key.split("+");
    const last = parts.pop() || "+";
    const mods = {
      ctrlKey: parts.includes("Control"),
      metaKey: parts.includes("Meta"),
      altKey: parts.includes("Alt"),
      shiftKey: parts.includes("Shift"),
    };
    await this.act({
      kind: "key",
      at: on ? this.here.aim(on).at : [],
      label: `${key} key`,
      key: last,
      code: /^[a-z]$/i.test(last) ? `Key${last.toUpperCase()}` : last,
      mods,
    });
  }
  shot() {
    return {
      ...this.here.shot(this.looked),
      pressed: this.pressed,
      notes: this.notes.map((node) => {
        if (!node) return null;
        const { x, y, width, height } = node.getBoundingClientRect();
        return { at: this.here.aim(node).at, box: { x, y, width, height } };
      }),
    };
  }
}

class Finder {
  readonly driver: Driver;
  readonly query: Query | undefined;
  constructor(driver: Driver, query?: Query) {
    this.driver = driver;
    this.query = query;
  }
  #in(query: Query) {
    return new Locator(this.driver, { ...query, in: this.query });
  }
  getByRole: LocatorFixture["getByRole"] = (role, name, options) =>
    this.#in({ by: "role", role, name, options });
  getByText: LocatorFixture["getByText"] = (text, options) =>
    this.#in({ by: "text", text, options });
  getByLabel: LocatorFixture["getByLabel"] = (text, options) =>
    this.#in({ by: "label", text, options });
  getByPlaceholder: LocatorFixture["getByPlaceholder"] = (text, options) =>
    this.#in({ by: "placeholder", text, options });
  getByTestId: LocatorFixture["getByTestId"] = (text) =>
    this.#in({ by: "testid", text });
}
class Locator extends Finder implements LocatorFixture {
  declare readonly query: Query;
  constructor(driver: Driver, query: Query) {
    super(driver, query);
  }
  filter({
    has,
    hasNot,
    ...text
  }: Parameters<LocatorFixture["filter"]>[0]): Locator {
    const inner = (x?: LocatorFixture): Query | undefined =>
      x instanceof Locator ? x.query : undefined;
    return new Locator(this.driver, {
      by: "filter",
      ...text,
      has: inner(has),
      hasNot: inner(hasNot),
      in: this.query,
    });
  }
  nth(at: number) {
    return new Locator(this.driver, { by: "nth", at, in: this.query });
  }
  first() {
    return this.nth(0);
  }
  last() {
    return this.nth(-1);
  }
  async click() {
    await this.driver.act({
      kind: "click",
      ...this.driver.here.aim(await this.driver.one(this.query)),
    });
  }
  tap() {
    return this.click();
  }
  async fill(value: string) {
    await this.driver.act({
      kind: "input",
      value,
      ...this.driver.here.aim(await this.driver.one(this.query)),
    });
  }
  async press(key: string) {
    await this.driver.press(key, await this.driver.one(this.query));
  }
  async check() {
    if (!ticked(await this.driver.one(this.query))) await this.click();
  }
  async uncheck() {
    if (ticked(await this.driver.one(this.query))) await this.click();
  }
  async selectOption(want: string) {
    const { options } = (await this.driver.one(
      this.query,
    )) as Partial<HTMLSelectElement>;
    const option = [...(options ?? [])].find(
      ({ value, label }) => value === want || label === want,
    );
    if (!option)
      throw new Error(`${written(this.query)} has no option “${want}”`);
    await this.fill(option.value);
  }
  async waitFor({
    state = "visible",
    timeout,
  }: { state?: "visible" | "hidden"; timeout?: number } = {}) {
    await (state === "visible"
      ? expect(this).toBeVisible({ timeout })
      : expect(this).toBeHidden({ timeout }));
  }
}
class Browser implements BrowserFixture {
  readonly driver: Driver;
  constructor(driver: Driver) {
    this.driver = driver;
  }
  locator(selector: string) {
    return new Locator(this.driver, { by: "css", selector });
  }
  back() {
    return this.driver.act({ kind: "history", by: -1, label: "Back", at: [] });
  }
  forward() {
    return this.driver.act({
      kind: "history",
      by: 1,
      label: "Forward",
      at: [],
    });
  }
  async route(pattern: Pattern, handler: Handler) {
    this.driver.route(pattern, handler);
  }
  readonly keyboard = { press: (key: string) => this.driver.press(key) };
}

/** どれか1つの要素について確かめる物 */
type One =
  | "toBeEnabled"
  | "toBeDisabled"
  | "toBeChecked"
  | "toHaveText"
  | "toContainText"
  | "toHaveValue";
const text = (want: TextMatch) =>
  typeof want === "string" ? `“${want}”` : String(want);
const off = (node: Element) => node.matches(":disabled, [aria-disabled=true]");
const ONE: {
  [K in One]: {
    is: (node: Element, want: TextMatch) => boolean;
    /** 違った時と、not を付けて違った時に言うこと */ say: (
      want: TextMatch,
    ) => [string, string];
  };
} = {
  toBeEnabled: {
    is: (node) => !off(node),
    say: () => ["is disabled", "is enabled"],
  },
  toBeDisabled: { is: off, say: () => ["is enabled", "is disabled"] },
  toBeChecked: { is: ticked, say: () => ["isn’t checked", "is checked"] },
  toHaveText: {
    is: (node, want) => matches(textOf(node), want),
    say: (want) => [`text isn’t ${text(want)}`, `text is ${text(want)}`],
  },
  toContainText: {
    is: (node, want) =>
      typeof want === "string"
        ? textOf(node).includes(words(want))
        : want.test(textOf(node)),
    say: (want) => [`doesn’t show ${text(want)}`, `shows ${text(want)}`],
  },
  toHaveValue: {
    is: (node, want) => {
      const { value = "" } = node as Partial<HTMLInputElement>;
      return typeof want === "string" ? value === want : want.test(value);
    },
    say: (want) => [`value isn’t ${text(want)}`, `value is ${text(want)}`],
  },
};
async function hold(
  not: boolean,
  what: () => string,
  is: () => boolean,
  { timeout = WAIT }: { timeout?: number } = {},
) {
  for (const end = performance.now() + timeout; is() === not; await sleep(25))
    if (performance.now() > end) throw new Wrong(what());
}

function ofLocator(locator: Locator, not = false): LocatorExpectation {
  const { driver, query } = locator;
  const found = () => driver.here.all(query);
  const visible = () => {
    const nodes = found();
    if (nodes.length > 1)
      throw new Error(`${nodes.length} matches for ${written(query)}`);
    if (!not) driver.looked ??= nodes[0];
    return Boolean(nodes[0]?.checkVisibility({ visibilityProperty: true }));
  };
  const one = (name: One) => (want?: unknown, more?: { timeout?: number }) => {
    const [expected, wait] = name.startsWith("toBe")
      ? ["", want as { timeout?: number } | undefined]
      : [want as TextMatch, more];
    let none = true;
    return hold(
      not,
      () =>
        none
          ? `${written(query)} not found`
          : `${written(query)} ${ONE[name].say(expected)[Number(not)]}`,
      () => {
        const nodes = found();
        if (nodes.length > 1)
          throw new Error(`${nodes.length} matches for ${written(query)}`);
        const [node] = nodes;
        none = !node;
        if (!node) return not;
        driver.looked ??= node;
        return ONE[name].is(node, expected);
      },
      wait,
    );
  };
  return {
    get not() {
      return ofLocator(locator, !not);
    },
    toBeVisible: (wait) =>
      hold(
        not,
        () => `${written(query)} ${not ? "is still visible" : "isn’t visible"}`,
        visible,
        wait,
      ),
    toBeHidden: (wait) =>
      hold(
        !not,
        () => `${written(query)} ${not ? "isn’t visible" : "is still visible"}`,
        visible,
        wait,
      ),
    toHaveCount: (count, wait) =>
      hold(
        not,
        () =>
          not
            ? `${count} matches for ${written(query)}`
            : `Expected ${count} of ${written(query)}, found ${found().length}`,
        () => found().length === count,
        wait,
      ),
    toBeEnabled: one("toBeEnabled"),
    toBeDisabled: one("toBeDisabled"),
    toBeChecked: one("toBeChecked"),
    toHaveText: one("toHaveText"),
    toContainText: one("toContainText"),
    toHaveValue: one("toHaveValue"),
  };
}
function ofBrowser(browser: Browser, not = false): BrowserExpectation {
  const { driver } = browser;
  return {
    get not() {
      return ofBrowser(browser, !not);
    },
    toHaveURL: (want, wait) =>
      hold(
        not,
        () => `URL ${not ? "is still" : "isn’t"} ${text(want)}`,
        () => {
          const { href = "" } = driver.place ?? {};
          return typeof want === "string"
            ? new URL(want, location.origin).href === href
            : want.test(href);
        },
        wait,
      ),
    toHaveTitle: (want, wait) =>
      hold(
        not,
        () => `Page title ${not ? "is still" : "isn’t"} ${text(want)}`,
        () => matches(driver.title, want),
        wait,
      ),
  };
}
export function expect(target: LocatorFixture): LocatorExpectation;
export function expect(target: BrowserFixture): BrowserExpectation;
export function expect(
  target: LocatorFixture | BrowserFixture,
): LocatorExpectation | BrowserExpectation {
  if (target instanceof Locator) return ofLocator(target);
  if (target instanceof Browser) return ofBrowser(target);
  throw new Error("expect takes a locator or browser");
}

/** note が付いた要素。指すのは1つなので、見えている初めの1つにする */
async function met(target: LocatorFixture): Promise<Element | null> {
  if (!(target instanceof Locator))
    throw new Error(
      "expect takes a function that returns a locator or sf.expect",
    );
  for (const end = performance.now() + WAIT; ; await sleep(25)) {
    const node = target.driver.here
      .all(target.query)
      .find((x) => x.checkVisibility({ visibilityProperty: true }));
    if (node || performance.now() > end) return node ?? null;
  }
}

/** 流し終えて、開いたままの画面 */
export interface Stage {
  seat: HTMLIFrameElement;
  close(): void;
}
export async function run(
  root: ParentNode & Node,
  scenes: Scene[],
  size: Frame["size"],
  writes: boolean,
  turn: () => Promise<void>,
  took: (id: string, shot: ReturnType<Driver["shot"]>) => Promise<void>,
  /** 渡すと、流した後も画面を閉じずに渡す。閉じるのは受け取った側 */
  keep?: (stage: Stage) => void,
): Promise<Verdict["wrong"]> {
  const driver = new Driver(root, size, writes, turn);
  const fixtures: Fixtures = {
    app: { open: (path = "/") => driver.open(path) },
    screen: new Finder(driver),
    browser: new Browser(driver),
  };
  const wrong: Verdict["wrong"] = {};
  try {
    for (const [i, { id, own, k, screen }] of scenes.entries()) {
      if (!screen.act) {
        const next = scenes.slice(i).find((x) => x.own && x.screen.act);
        if (next) wrong[next.k] = `“${screen.title}” isn’t built yet`;
        return wrong;
      }
      driver.pressed = [];
      driver.looked = undefined;
      driver.notes = [];
      let failed: unknown;
      try {
        await screen.act(fixtures);
      } catch (e) {
        failed = e;
      }
      const missing: string[] = [];
      if (own && driver.page && (!failed || failed instanceof Wrong))
        for (const { check, text, must } of screen.notes) {
          if (!check) {
            driver.notes.push(null);
            continue;
          }
          const first: Element | undefined = driver.looked;
          driver.looked = undefined;
          let node: Element | null = null;
          try {
            const target = await check(fixtures);
            node = target ? await met(target) : (driver.looked ?? null);
            if (must && target && !node)
              missing.push(`Element not found: ${text}`);
          } catch (e) {
            node = driver.looked ?? null;
            if (must)
              missing.push(`${text} (${e instanceof Error ? e.message : e})`);
          }
          driver.notes.push(node);
          driver.looked = first ?? node ?? undefined;
        }
      const stop = failed && !(failed instanceof Wrong);
      const why = driver.page?.held()
        ? "Sends a write. Press Run to allow it"
        : failed
          ? failed instanceof Error
            ? failed.message
            : String(failed)
          : missing.length
            ? missing.join("\n")
            : driver.page?.upset();
      if (own && why) wrong[k] = why;
      if (own && driver.page) await took(id, driver.shot());
      if (stop)
        return own ? wrong : { 0: `Stopped at “${screen.title}”: ${why}` };
    }
    return wrong;
  } finally {
    const { seat } = driver;
    if (keep && seat) keep({ seat, close: () => driver.close() });
    else driver.close();
  }
}
