export declare const PATH = "/__scryflow";
export declare const inject: (html: string) => string;
export interface ServerOptions {
  /**
   * フローのファイルを選ぶ glob。root から見た path に当てる。既定は、どこに置いた `*.flow.ts` も選ぶ。
   * `node_modules` と `dist` と、`.` で始まるフォルダは、glob が合っても見ない
   */
  include?: string | readonly string[];
}
export declare function scryflowServer(
  root: string,
  options?: ServerOptions,
): (request: Request) => Promise<Response>;
