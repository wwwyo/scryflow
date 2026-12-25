// 記録した状態は IndexedDB に、ページをまたいで要る印は sessionStorage に置く。どちらもこのブラウザの外へは出ない。
import type { Did, Frame, State, Storages } from "./types.ts";

const PREFIX = "debug-mode:";
/** これより増えたら、変化の小さい物から消す */
const MOST = 200;

const asked = <T>(request: IDBRequest<T>) => new Promise<T>((done, fail) => {
  request.onsuccess = () => done(request.result);
  request.onerror = () => fail(request.error);
});
let opened: Promise<IDBDatabase> | undefined;
/** states は一覧を速く読むための、frames の軽い写し */
const store = async (name: "states" | "frames", mode: IDBTransactionMode) => {
  opened ??= (() => {
    const request = indexedDB.open("debug-mode", 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const old of [...db.objectStoreNames]) db.deleteObjectStore(old);
      for (const each of ["states", "frames"]) db.createObjectStore(each, { keyPath: "id" });
    };
    return asked(request);
  })();
  return (await opened).transaction(name, mode).objectStore(name);
};

export const states = async (): Promise<State[]> => (await asked<State[]>((await store("states", "readonly")).getAll())).sort((a, b) => a.made - b.made);
export const get = async (id: string): Promise<Frame | undefined> => asked<Frame | undefined>((await store("frames", "readonly")).get(id));
const save = async ({ id, made, title, page, size, grid, change, link }: State) => {
  await asked((await store("states", "readwrite")).put({ id, made, title, page, size, grid, change, link } satisfies State));
};
export const put = async (frame: Frame) => {
  await asked((await store("frames", "readwrite")).put(frame));
  await save(frame);
  const all = await states();
  const spare = all.filter(({ id }) => id !== frame.id).sort((a, b) => a.change - b.change || a.made - b.made)[0];
  if (all.length > MOST && spare) await remove(spare);
};
/** 消した状態の次にあった物は、前の状態につなぎ直す */
export const remove = async (gone: Pick<State, "id" | "link">) => {
  const before = gone.link?.kind === "step" ? gone.link.steps : [];
  for (const next of await states()) {
    if (next.link?.from !== gone.id) continue;
    const { link } = next;
    const from = gone.link?.from;
    await save({ ...next, link: !from ? null : link.kind === "step" ? { ...link, from, steps: [...before, ...link.steps] } : { ...link, from } });
  }
  for (const name of ["states", "frames"] as const) await asked((await store(name, "readwrite")).delete(gone.id));
};
export const clear = async () => { for (const name of ["states", "frames"] as const) await asked((await store(name, "readwrite")).clear()); };

interface Marks {
  /** いる状態と、そこからした操作。次に記録する物はここにつながる */
  now: { id: string; since: Did[] };
  /** この URL を開いたら、この状態に戻す。retake は、戻したら撮り直して次へ進む物の残り */
  restore: { id: string; url: string; storages: Storages; retake: string[] };
  /** 状態に戻す前の、本人の保存領域 */
  before: Storages;
  /** 俯瞰に出す枠の細かさ */
  fineness: number;
  /** 要件の欄を開いているか */
  panel: true;
}
export const marks = {
  get: <K extends keyof Marks>(key: K): Marks[K] | null => JSON.parse(sessionStorage.getItem(PREFIX + key) ?? "null"),
  set: <K extends keyof Marks>(key: K, value: Marks[K] | null) => value === null ? sessionStorage.removeItem(PREFIX + key) : sessionStorage.setItem(PREFIX + key, JSON.stringify(value)),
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
