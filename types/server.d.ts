export declare const PATH = "/__specflow";
export declare const inject: (html: string) => string;
export interface Options {
  /** ユーザーフローを `<機能>.e2e.ts` に書くフォルダ */
  tests?: string;
}
export declare function specflowServer(
  root: string,
  options?: Options,
): (request: Request) => Promise<Response>;
