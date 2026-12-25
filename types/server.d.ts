export declare const PATH = "/__debug-mode";
export declare const inject: (html: string) => string;
export interface Options {
  /** `screens/<機能>/*.md` に要件を置くフォルダ */
  design?: string;
}
export declare function debugServer(root: string, options?: Options): (request: Request) => Promise<Response>;
