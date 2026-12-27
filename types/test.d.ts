// フローを書く時の語彙。名前と引数は e2e（https://e2e.com）の `@e2e-dev/web` にそろえてある。
export type TextMatch = string | RegExp;
export interface TextOptions {
  /** false なら、大文字小文字を問わず一部だけ合えばよい */
  exact?: boolean;
  /** true なら、見えている物だけ */
  visible?: boolean;
}
export interface RoleOptions extends TextOptions {
  level?: number;
  checked?: boolean;
  expanded?: boolean;
  disabled?: boolean;
}
export interface Screen {
  getByRole(role: string, name?: TextMatch, options?: RoleOptions): Locator;
  getByText(text: TextMatch, options?: TextOptions): Locator;
  getByLabel(text: TextMatch, options?: TextOptions): Locator;
  getByPlaceholder(text: TextMatch, options?: TextOptions): Locator;
  getByTestId(id: TextMatch): Locator;
}
export interface Locator extends Screen {
  filter(options: {
    hasText?: TextMatch;
    hasNotText?: TextMatch;
    has?: Locator;
    hasNot?: Locator;
  }): Locator;
  first(): Locator;
  last(): Locator;
  nth(index: number): Locator;
  click(): Promise<void>;
  tap(): Promise<void>;
  fill(value: string): Promise<void>;
  /** `Enter`、`Control+K` など */
  press(key: string): Promise<void>;
  check(): Promise<void>;
  uncheck(): Promise<void>;
  selectOption(value: string): Promise<void>;
  waitFor(options?: {
    state?: "visible" | "hidden";
    timeout?: number;
  }): Promise<void>;
}
export interface App {
  open(path?: string): Promise<void>;
}
export interface Route {
  readonly request: {
    readonly url: string;
    readonly method: string;
    readonly postData?: string;
  };
  /** 本物の返事を読む */
  fetch(): Promise<{
    readonly status: number;
    json(): Promise<any>;
    text(): Promise<string>;
  }>;
  fulfill(response: {
    status?: number;
    headers?: Record<string, string>;
    contentType?: string;
    json?: unknown;
    body?: string;
  }): Promise<void>;
  continue(): Promise<void>;
  abort(): Promise<void>;
}
export interface Browser {
  locator(selector: string): Locator;
  back(): Promise<void>;
  forward(): Promise<void>;
  /** 通信の返事を替える。`*` は1区切り、`**` は `/` もまたぐ */
  route(
    pattern: string | RegExp | { method: string; url: string | RegExp },
    handler: (route: Route) => void | Promise<void>,
  ): Promise<void>;
  readonly keyboard: { press(key: string): Promise<void> };
}
export interface Fixtures {
  app: App;
  screen: Screen;
  browser: Browser;
}

interface Wait {
  timeout?: number;
}
export interface LocatorExpectation {
  readonly not: LocatorExpectation;
  toBeVisible(options?: Wait): Promise<void>;
  toBeHidden(options?: Wait): Promise<void>;
  toBeEnabled(options?: Wait): Promise<void>;
  toBeDisabled(options?: Wait): Promise<void>;
  toBeChecked(options?: Wait): Promise<void>;
  /** 字の全体 */
  toHaveText(text: TextMatch, options?: Wait): Promise<void>;
  /** 字の一部 */
  toContainText(text: TextMatch, options?: Wait): Promise<void>;
  toHaveValue(value: TextMatch, options?: Wait): Promise<void>;
  toHaveCount(count: number, options?: Wait): Promise<void>;
}
export interface BrowserExpectation {
  readonly not: BrowserExpectation;
  toHaveURL(url: TextMatch, options?: Wait): Promise<void>;
  toHaveTitle(title: TextMatch, options?: Wait): Promise<void>;
}

/** いちばん外は機能、その中はフロー。フローの中に書くと、すぐ上の画面から分かれたフローになる */
export declare const describe: (title: string, body: () => void) => void;
/** 画面1つ。すぐ上の `test` の続きから始まる */
export declare const test: {
  (title: string, body: (fixtures: Fixtures) => Promise<void>): void;
  /** まだ無い画面 */
  todo(title: string): void;
};
export declare const expect: {
  /** need は、隣の `<機能>.md` に `- 名前: 文` で書いた要件の名前。画面の下に、その文が出る */
  (target: Locator, need?: string): LocatorExpectation;
  (target: Browser): BrowserExpectation;
};
