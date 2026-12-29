/// <reference path="./md.d.ts" />
// フローを書く時の語彙。名前と引数は e2e（https://e2e.com）の `@e2e-dev/web` にそろえてある。
export type TextMatch = string | RegExp;
export interface TextOptions {
  /** 既定は true で、前後の空白を除いた全体が合う物。false なら、大文字小文字を問わず一部だけ合えばよい */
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
  /** hasText と hasNotText は、大文字小文字を問わず一部だけ見る */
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
  /** アプリを path で開く。既定は `/` */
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
  /** 要素が無い時も通る */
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

/** `import billing from "./billing.md"` で読み込んだ物 */
export interface Markdown {
  readonly path: string;
  readonly text: string;
}

/** 文をそのまま書くか、import した Markdown を渡す。`{ name, text }` で書くと、その名前が付く */
export type Text = string | Markdown | Named;
export interface Named {
  readonly name: string;
  readonly text: string | Markdown;
}
type Many<T> = T | readonly T[];
/** 要素を返すと、それが見えるかを確かめる。ほかの事は `sf.expect` で確かめる */
export type Check = (fixtures: Fixtures) => Locator | Promise<void>;

export interface TodoOptions {
  /** 作ったら満たす仕様。いくつでも書ける */
  expect?: Many<string>;
  /** 仕様以外に書いておく事 */
  note?: Many<Text>;
}
export interface StepOptions {
  /** する操作。前の step の続きから始まり、始めの step は `app.open()` で開く */
  act: (fixtures: Fixtures) => Promise<void>;
  /** その画面の仕様。`{ 文: 確かめ方 }` で書き、文の通りでなければ、だめになる。文だけなら確かめない */
  expect?: Many<string | Record<string, Check>>;
  /** 仕様以外に書いておく事。`{ 文: 要素 }` で書くと、その要素に付く */
  note?: Many<Text | Record<string, (fixtures: Fixtures) => Locator>>;
}
/** フローの中の1か所。`flow.at("step の名前")` で作る */
export interface Point {
  readonly after: number;
}
export interface FlowOptions {
  /** 別のフローの途中から始める時の、その場所 */
  from?: Point;
  /** このフロー全体について書いておく事 */
  note?: Many<Text>;
}
/**
 * ユーザーフロー。step をつなぐ。つなぐたびに新しい物を返し、元は変わらない。
 * 流すたびに、空の保存領域で始めの step から流す。from があれば、その step までを先に流す。
 * Step は、これまでの step の名前
 */
export interface Flow<Step extends string> {
  /** 操作1つと、その後の画面 */
  step<const Name extends string>(
    name: Name,
    options: StepOptions,
  ): Flow<Step | Name>;
  /** まだ作っていない画面 */
  todo<const Name extends string>(
    name: Name,
    options?: TodoOptions,
  ): Flow<Step | Name>;
  /** その step の後。別のフローの from に渡す */
  at(step: Step): Point;
}
export interface SpecOptions {
  /** 見せる順。途中から始まるフローも、ここに並べる */
  flows: readonly Flow<string>[];
}
/** 機能1つ。`*.flow.ts` から `export const 名前 = sf.spec(…)` で export する */
export interface Spec {
  readonly text: Text;
}

/** 要件と、操作の流れ。同じ物がそのまま test になる */
export declare const sf: {
  /** name か、text の始めの行が機能の名前になり、後ろが何のためかになる */
  spec(text: Text, options: SpecOptions): Spec;
  flow(name: string, options?: FlowOptions): Flow<never>;
  /** 確かめる。step の expect に書いた物は画面に出て、act の中に書いた物は出ない */
  expect: {
    (target: Locator): LocatorExpectation;
    (target: Browser): BrowserExpectation;
  };
};
