// フローを、見えない iframe の中で始めから流す。`test` に渡す app・screen・browser と、`expect` もここにある。
import type { BrowserExpectation, LocatorExpectation, Browser as BrowserFixture, Fixtures, Locator as LocatorFixture, Route, TextMatch } from "../types/test.d.ts";
import { el, sleep, textOf, words } from "./dom.ts";
import type { Scene } from "./flows.ts";
import type { Inside, Job, Seat, Shot } from "./inside.ts";
import { matches, ticked, written, type Query } from "./locate.ts";
import type { Path, Reply, Step, Verdict } from "./types.ts";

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
  if (typeof pattern === "object") return pattern.method.toUpperCase() === method && fits(pattern.url, method, url);
  const glob = pattern.replace(/[.+^${}()|[\]\\?]/g, "\\$&").replace(/\*\*|\*/g, (x) => x === "*" ? "[^/]*" : ".*");
  return new RegExp(`^${glob}$`).test(pattern.startsWith("/") ? url.slice(new URL(url).origin.length) : url);
};
async function answered(handler: Handler, request: Request, body: string, real: () => Promise<Response>): Promise<Reply | null> {
  let said: Reply | null | undefined;
  const route: Route = {
    request: { url: request.url, method: request.method, ...body && { postData: body } },
    fetch: real,
    fulfill: async ({ status = 200, headers = {}, contentType, json, body: text = "" }) => {
      const type = contentType ?? (json === undefined ? null : "application/json");
      said = { kind: "response", status, statusText: "", headers: [...Object.entries(headers), ...type ? [["content-type", type] as [string, string]] : []], body: new Blob([json === undefined ? text : JSON.stringify(json)]) };
    },
    continue: async () => { said = null; },
    abort: async () => { said = { kind: "failed" }; },
  };
  await handler(route);
  if (said === undefined) throw new Error("browser.route の中で、fulfill・continue・abort のどれかを呼んでください");
  return said;
}

class Driver {
  /** この画面までに操作した所。前の画面の上に出す */
  pressed: Path[] = [];
  /** 確かめた要素。写す時に見える所へ動かす */
  looked?: Element;
  page?: Inside;
  readonly #root: ParentNode & Node;
  readonly #routes: { pattern: Pattern; handler: Handler }[] = [];
  readonly #job: Job;
  #seat?: Seat;

  constructor(root: ParentNode & Node, writes: boolean) {
    this.#root = root;
    this.#job = {
      local: new Map(), session: new Map(), writes,
      answer: async (request, body, real) => {
        const route = this.#routes.findLast(({ pattern }) => fits(pattern, request.method, request.url));
        return route ? answered(route.handler, request, body, real) : null;
      },
    };
  }
  route(pattern: Pattern, handler: Handler) { this.#routes.push({ pattern, handler }); }
  /** 開き直しても、保存領域は残る */
  async open(path: string) {
    this.close();
    const seat: Seat = el("iframe", { className: "seat", tabIndex: -1, ariaHidden: "true" });
    seat.debugJob = this.#job;
    seat.style.width = `${innerWidth}px`;
    seat.style.height = `${innerHeight}px`;
    seat.src = path;
    this.#seat = seat;
    this.#job.page = undefined;
    this.#root.append(seat);
    this.pressed = [];
    this.page = await this.#settled();
    if (!this.page) throw new Error(`${path} が開きません`);
  }
  close() { this.#seat?.remove(); }
  get here() {
    if (!this.page) throw new Error("先に app.open() で画面を開いてください");
    return this.page;
  }
  get place() { return this.#seat?.contentWindow?.location; }
  get title() { return this.#seat?.contentDocument?.title ?? ""; }

  /** ページが開くか、今のページで済むまで待つ */
  async #settled(old?: Inside, done = () => false): Promise<Inside | undefined> {
    const job = this.#job;
    for (const end = performance.now() + PATIENCE; performance.now() < end; await sleep(10)) {
      if (job.page && job.page !== old) { if (job.page.ready) return job.page; } else if (old && done() && !old.leaving) return old;
    }
  }
  async act(step: Step) {
    const page = this.here;
    let found: boolean | undefined;
    void page.act(step).then((x) => { found = x; });
    this.page = await this.#settled(page, () => found !== undefined);
    if (!this.page) throw new Error(`「${step.label}」の先のページが開きません`);
    if (this.page === page && !found) throw new Error(`「${step.label}」が見つかりません`);
    if (step.at.length) this.pressed.push(step.at);
  }
  /** 操作する要素。1つに決まるまで待つ */
  async one(query: Query) {
    let found: Element[] = [];
    for (const end = performance.now() + WAIT; ; await sleep(20)) {
      found = this.here.all(query);
      const [node] = found;
      if (found.length === 1 && node?.checkVisibility()) return node;
      if (performance.now() > end) throw new Error(found.length > 1 ? `${written(query)} が ${found.length} つあります` : `${written(query)} が${found.length ? "見えません" : "見つかりません"}`);
    }
  }
  async press(key: string, on?: Element) {
    const parts = key.split("+");
    const last = parts.pop() || "+";
    const mods = { ctrlKey: parts.includes("Control"), metaKey: parts.includes("Meta"), altKey: parts.includes("Alt"), shiftKey: parts.includes("Shift") };
    await this.act({ kind: "key", at: on ? this.here.aim(on).at : [], label: `${key} キー`, key: last, code: /^[a-z]$/i.test(last) ? `Key${last.toUpperCase()}` : last, mods });
  }
  shot(): Shot { return this.here.shot(this.looked); }
}

class Finder {
  readonly driver: Driver;
  readonly query: Query | undefined;
  constructor(driver: Driver, query?: Query) { this.driver = driver; this.query = query; }
  #in(query: Query) { return new Locator(this.driver, { ...query, in: this.query }); }
  getByRole: LocatorFixture["getByRole"] = (role, name, options) => this.#in({ by: "role", role, name, options });
  getByText: LocatorFixture["getByText"] = (text, options) => this.#in({ by: "text", text, options });
  getByLabel: LocatorFixture["getByLabel"] = (text, options) => this.#in({ by: "label", text, options });
  getByPlaceholder: LocatorFixture["getByPlaceholder"] = (text, options) => this.#in({ by: "placeholder", text, options });
  getByTestId: LocatorFixture["getByTestId"] = (text) => this.#in({ by: "testid", text });
}
class Locator extends Finder implements LocatorFixture {
  declare readonly query: Query;
  constructor(driver: Driver, query: Query) { super(driver, query); }
  filter({ has, hasNot, ...text }: Parameters<LocatorFixture["filter"]>[0]): Locator {
    const inner = (x?: LocatorFixture): Query | undefined => x instanceof Locator ? x.query : undefined;
    return new Locator(this.driver, { by: "filter", ...text, has: inner(has), hasNot: inner(hasNot), in: this.query });
  }
  nth(at: number) { return new Locator(this.driver, { by: "nth", at, in: this.query }); }
  first() { return this.nth(0); }
  last() { return this.nth(-1); }
  async click() { await this.driver.act({ kind: "click", ...this.driver.here.aim(await this.driver.one(this.query)) }); }
  tap() { return this.click(); }
  async fill(value: string) { await this.driver.act({ kind: "input", value, ...this.driver.here.aim(await this.driver.one(this.query)) }); }
  async press(key: string) { await this.driver.press(key, await this.driver.one(this.query)); }
  async check() { if (!ticked(await this.driver.one(this.query))) await this.click(); }
  async uncheck() { if (ticked(await this.driver.one(this.query))) await this.click(); }
  async selectOption(want: string) {
    const { options } = await this.driver.one(this.query) as Partial<HTMLSelectElement>;
    const option = [...options ?? []].find(({ value, label }) => value === want || label === want);
    if (!option) throw new Error(`${written(this.query)} に「${want}」がありません`);
    await this.fill(option.value);
  }
  async waitFor({ state = "visible", timeout }: { state?: "visible" | "hidden"; timeout?: number } = {}) { await (state === "visible" ? expect(this).toBeVisible({ timeout }) : expect(this).toBeHidden({ timeout })); }
}
class Browser implements BrowserFixture {
  readonly driver: Driver;
  constructor(driver: Driver) { this.driver = driver; }
  locator(selector: string) { return new Locator(this.driver, { by: "css", selector }); }
  back() { return this.driver.act({ kind: "history", by: -1, label: "戻る", at: [] }); }
  forward() { return this.driver.act({ kind: "history", by: 1, label: "進む", at: [] }); }
  async route(pattern: Pattern, handler: Handler) { this.driver.route(pattern, handler); }
  readonly keyboard = { press: (key: string) => this.driver.press(key) };
}

/** どれか1つの要素について確かめる物 */
type One = "toBeEnabled" | "toBeDisabled" | "toBeChecked" | "toHaveText" | "toContainText" | "toHaveValue";
const text = (want: TextMatch) => typeof want === "string" ? `「${want}」` : String(want);
const off = (node: Element) => node.matches(":disabled, [aria-disabled=true]");
const ONE: { [K in One]: { is: (node: Element, want: TextMatch) => boolean; /** 違った時と、not を付けて違った時に言うこと */ say: (want: TextMatch) => [string, string] } } = {
  toBeEnabled: { is: (node) => !off(node), say: () => ["が押せません", "が押せます"] },
  toBeDisabled: { is: off, say: () => ["が押せます", "が押せません"] },
  toBeChecked: { is: ticked, say: () => ["にチェックが付いていません", "にチェックが付いています"] },
  toHaveText: { is: (node, want) => matches(textOf(node), want), say: (want) => [`の字が${text(want)}ではありません`, `の字が${text(want)}です`] },
  toContainText: { is: (node, want) => typeof want === "string" ? textOf(node).includes(words(want)) : want.test(textOf(node)), say: (want) => [`に${text(want)}と出ていません`, `に${text(want)}と出ています`] },
  toHaveValue: { is: (node, want) => { const { value = "" } = node as Partial<HTMLInputElement>; return typeof want === "string" ? value === want : want.test(value); }, say: (want) => [`の値が${text(want)}ではありません`, `の値が${text(want)}です`] },
};
async function hold(not: boolean, what: () => string, is: () => boolean, { timeout = WAIT }: { timeout?: number } = {}) {
  for (const end = performance.now() + timeout; is() === not; await sleep(25)) if (performance.now() > end) throw new Wrong(what());
}

function ofLocator(locator: Locator, not = false): LocatorExpectation {
  const { driver, query } = locator;
  const found = () => driver.here.all(query);
  const visible = () => {
    const nodes = found();
    if (nodes.length > 1) throw new Error(`${written(query)} が ${nodes.length} つあります`);
    if (!not) driver.looked ??= nodes[0];
    return Boolean(nodes[0]?.checkVisibility({ visibilityProperty: true }));
  };
  const one = (name: One) => (want?: unknown, more?: { timeout?: number }) => {
    const [expected, wait] = name.startsWith("toBe") ? ["", want as { timeout?: number } | undefined] : [want as TextMatch, more];
    let none = true;
    return hold(not, () => none ? `${written(query)} が見つかりません` : `${written(query)} ${ONE[name].say(expected)[Number(not)]}`, () => {
      const nodes = found();
      if (nodes.length > 1) throw new Error(`${written(query)} が ${nodes.length} つあります`);
      const [node] = nodes;
      none = !node;
      if (!node) return not;
      driver.looked ??= node;
      return ONE[name].is(node, expected);
    }, wait);
  };
  return {
    get not() { return ofLocator(locator, !not); },
    toBeVisible: (wait) => hold(not, () => `${written(query)} が${not ? "まだ見えています" : "見えません"}`, visible, wait),
    toBeHidden: (wait) => hold(!not, () => `${written(query)} が${not ? "見えません" : "まだ見えています"}`, visible, wait),
    toHaveCount: (count, wait) => hold(not, () => not ? `${written(query)} が ${count} つあります` : `${written(query)} は ${count} つのはずが、${found().length} つあります`, () => found().length === count, wait),
    toBeEnabled: one("toBeEnabled"), toBeDisabled: one("toBeDisabled"), toBeChecked: one("toBeChecked"), toHaveText: one("toHaveText"), toContainText: one("toContainText"), toHaveValue: one("toHaveValue"),
  };
}
function ofBrowser(browser: Browser, not = false): BrowserExpectation {
  const { driver } = browser;
  return {
    get not() { return ofBrowser(browser, !not); },
    toHaveURL: (want, wait) => hold(not, () => `URL が${text(want)}${not ? "のまま" : "ではありません"}`, () => { const { href = "" } = driver.place ?? {}; return typeof want === "string" ? new URL(want, location.origin).href === href : want.test(href); }, wait),
    toHaveTitle: (want, wait) => hold(not, () => `ページの題名が${text(want)}${not ? "のまま" : "ではありません"}`, () => matches(driver.title, want), wait),
  };
}
export function expect(target: LocatorFixture): LocatorExpectation;
export function expect(target: BrowserFixture): BrowserExpectation;
export function expect(target: LocatorFixture | BrowserFixture): LocatorExpectation | BrowserExpectation {
  if (target instanceof Locator) return ofLocator(target);
  if (target instanceof Browser) return ofBrowser(target);
  throw new Error("expect には、screen で探した要素か browser を渡してください");
}

export async function run(root: ParentNode & Node, scenes: Scene[], writes: boolean, took: (id: string, shot: Shot & { pressed: Path[] }) => Promise<void>): Promise<Pick<Verdict, "wrong" | "todo">> {
  const driver = new Driver(root, writes);
  const fixtures: Fixtures = { app: { open: (path = "/") => driver.open(path) }, screen: new Finder(driver), browser: new Browser(driver) };
  const wrong: Verdict["wrong"] = {};
  try {
    for (const { id, own, k, screen } of scenes) {
      if (!screen.body) return { wrong, todo: true };
      driver.pressed = [];
      driver.looked = undefined;
      let failed: unknown;
      try { await screen.body(fixtures); } catch (e) { failed = e; }
      const stop = failed && !(failed instanceof Wrong);
      const why = driver.page?.held() ? "書き込みがあるので、流すボタンを押した時だけ流します" : failed ? failed instanceof Error ? failed.message : String(failed) : driver.page?.upset();
      if (own && why) wrong[k] = why;
      if (own && driver.page) await took(id, { ...driver.shot(), pressed: driver.pressed });
      if (stop) return { wrong: own ? wrong : { 0: `「${screen.title}」で止まりました: ${why}` }, todo: false };
    }
    return { wrong, todo: false };
  } finally { driver.close(); }
}
