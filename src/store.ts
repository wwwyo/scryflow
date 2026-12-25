// 残した状態は IndexedDB に、ページをまたいで要る印は sessionStorage に置く。どちらもこのブラウザの外へは出ない。
import type { Frame, Path, Storages } from "./types.ts";

const PREFIX = "debug-mode:";

const asked = <T>(request: IDBRequest<T>) => new Promise<T>((done, fail) => {
  request.onsuccess = () => done(request.result);
  request.onerror = () => fail(request.error);
});
let opened: Promise<IDBDatabase> | undefined;
const frames = async (mode: IDBTransactionMode) => {
  opened ??= (() => {
    const request = indexedDB.open("debug-mode", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("frames", { keyPath: "id" });
    return asked(request);
  })();
  return (await opened).transaction("frames", mode).objectStore("frames");
};

export const all = async (): Promise<Frame[]> => (await asked<Frame[]>((await frames("readonly")).getAll())).sort((a, b) => a.made - b.made);
export const get = async (id: string): Promise<Frame | undefined> => asked<Frame | undefined>((await frames("readonly")).get(id));
export const put = async (frame: Frame) => { await asked((await frames("readwrite")).put(frame)); };
/** 消した状態の次にあった物は、前の状態につなぎ直す */
export const remove = async (frame: Frame) => {
  for (const next of await all()) if (next.link?.from === frame.id) await put({ ...next, link: frame.link && { ...next.link, from: frame.link.from } });
  await asked((await frames("readwrite")).delete(frame.id));
};

interface Marks {
  /** いる状態。次に残す物はここにつながる。cause はそこからの最初の操作 */
  now: { id: string; cause: { label: string; at: Path } | null };
  /** この URL を開いたら、この状態に戻す。retake は、戻したら撮り直して次へ進む物の残り */
  restore: { id: string; url: string; storages: Storages; retake: string[] };
  /** 状態に戻す前の、本人の保存領域 */
  before: Storages;
}
export const marks = {
  get: <K extends keyof Marks>(key: K): Marks[K] | null => JSON.parse(sessionStorage.getItem(PREFIX + key) ?? "null"),
  set: <K extends keyof Marks>(key: K, value: Marks[K] | null) => value ? sessionStorage.setItem(PREFIX + key, JSON.stringify(value)) : sessionStorage.removeItem(PREFIX + key),
};

const own = ([key]: [string, unknown]) => key.startsWith(PREFIX);
const entries = (storage: Storage) => Object.entries({ ...storage }) as [string, string][];
export const readStorages = (): Storages => ({ local: Object.fromEntries(entries(localStorage)), session: Object.fromEntries(entries(sessionStorage).filter((x) => !own(x))) });
export const writeStorages = ({ local, session }: Storages) => {
  localStorage.clear();
  for (const x of entries(sessionStorage)) if (!own(x)) sessionStorage.removeItem(x[0]);
  for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v);
  for (const [k, v] of Object.entries(session)) sessionStorage.setItem(k, v);
};
