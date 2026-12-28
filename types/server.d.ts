export declare const PATH = "/__scryflow";
export declare const inject: (html: string) => string;
/** root の下のどこに置いた `*.flow.ts` も読む。`node_modules` と `dist` と、`.` で始まるフォルダは見ない */
export declare function scryflowServer(
  root: string,
): (request: Request) => Promise<Response>;
