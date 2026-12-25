export declare const PATH = "/__debug-mode";
export declare const inject: (html: string) => string;
export interface Options {
  /** `flows/<機能>.json` にユーザーフローを置くフォルダ */
  design?: string;
}
export declare function debugServer(root: string, options?: Options): (request: Request) => Promise<Response>;
