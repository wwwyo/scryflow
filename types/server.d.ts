export declare const PATH = "/__specflow";
export declare const inject: (html: string) => string;
export interface Options {
  /** `<機能>.md` と `<機能>.flow.ts` を置くフォルダ。無ければ `specs` */
  specs?: string;
}
export declare function specflowServer(
  root: string,
  options?: Options,
): (request: Request) => Promise<Response>;
