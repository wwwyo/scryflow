import type { Exchange, Reply, Swap } from "./types.ts";

/** make は、ひな形のまま替えた時の種類 */
export interface Edit { target: Exchange; label: string; make: Swap["make"] | null; reply: { kind: "waiting" } | { kind: "text"; status: number; text: string } }

const hollow = (value: unknown): unknown => Array.isArray(value) ? []
  : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, hollow(v)])) : value;
/** 一覧を全部空にする。数や名前はそのまま */
export const empty = (json: string) => JSON.stringify(hollow(JSON.parse(json)), null, 2);
export const failing = () => JSON.stringify({ error: "Internal Server Error" }, null, 2);

/** 同じ依頼の返事を全部替える */
export function edited(exchanges: Exchange[], { target, reply }: Edit): Exchange[] {
  const next: Reply = reply.kind === "waiting" ? reply : {
    kind: "response", status: reply.status, statusText: "", body: new Blob([reply.text]),
    headers: target.reply.kind === "response" ? target.reply.headers : [["content-type", "application/json"]],
  };
  return exchanges.map((x) => x.method === target.method && x.url === target.url && x.body === target.body ? { ...x, reply: next } : x);
}

export const MADE: Record<Swap["make"], string> = { empty: "返事が空", error: "返事がエラー", none: "返事が届かない" };
const json = (status: number, text: string): Reply => ({ kind: "response", status, statusText: "", headers: [["content-type", "application/json"]], body: new Blob([text]) });
/** 流す時に、本物の返事から替えた返事を作る */
export async function swapped({ make }: Swap, real: () => Promise<Response>): Promise<Reply> {
  if (make === "none") return { kind: "waiting" };
  if (make === "error") return json(500, failing());
  const response = await real();
  return json(response.status, empty(await response.text()));
}
