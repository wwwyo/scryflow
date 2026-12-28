// 流して写した画面は IndexedDB に、ページをまたいで要る印は sessionStorage に置く。どちらもこのブラウザの外へは出ない。
import type {
  Frame,
  Mode,
  SizeName,
  Storages,
  Theme,
  Verdict,
} from "./types.ts";

const PREFIX = "scryflow:";

const asked = <T>(request: IDBRequest<T>) =>
  new Promise<T>((done, fail) => {
    request.onsuccess = () => done(request.result);
    request.onerror = () => fail(request.error);
  });
let opened: Promise<IDBDatabase> | undefined;
type Name = "frames" | "verdicts";
const store = async (name: Name, mode: IDBTransactionMode) => {
  opened ??= (() => {
    const request = indexedDB.open("scryflow", 6);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const old of [...db.objectStoreNames]) db.deleteObjectStore(old);
      for (const each of ["frames", "verdicts"] satisfies Name[])
        db.createObjectStore(each, { keyPath: "id" });
    };
    return asked(request);
  })();
  return (await opened).transaction(name, mode).objectStore(name);
};

export const frames = async (): Promise<Frame[]> =>
  asked((await store("frames", "readonly")).getAll());
export const get = async (id: string): Promise<Frame | undefined> =>
  asked<Frame | undefined>((await store("frames", "readonly")).get(id));
export const put = async (frame: Frame) => {
  await asked((await store("frames", "readwrite")).put(frame));
};
export const verdicts = async (): Promise<Verdict[]> =>
  asked((await store("verdicts", "readonly")).getAll());
export const judge = async (verdict: Verdict) => {
  await asked((await store("verdicts", "readwrite")).put(verdict));
};
/** 無くなった画面と結果を捨てる */
export const prune = async (scenes: Set<string>, flows: Set<string>) => {
  for (const [name, left] of [
    ["frames", scenes],
    ["verdicts", flows],
  ] as const) {
    const keys = await asked((await store(name, "readonly")).getAllKeys());
    for (const key of keys)
      if (!left.has(String(key)))
        await asked((await store(name, "readwrite")).delete(key));
  }
};

interface Marks {
  /** 開いている画面の id */
  now: string;
  /** この URL を開いたら、この画面に戻す */
  restore: { id: string; url: string; storages: Storages };
  /** 左の欄を開いているか */
  board: boolean;
  mode: Mode;
  /** 画面の大きさ。無ければブラウザの窓のまま */
  size: SizeName;
  /** アプリの見た目。無ければ OS の設定のまま */
  theme: Theme;
  /** 設定から開き直した。続けて選べるよう、設定を開いて出す */
  setting: boolean;
  /** コメントを声で書くか。無ければ書く */
  voice: boolean;
}
const session = window.sessionStorage;
const local = window.localStorage;
/** 左の欄の幅（px）。次に開いた時も同じにする */
export const width = {
  get: () => Number(local.getItem(`${PREFIX}width`)) || 304,
  set: (to: number) => local.setItem(`${PREFIX}width`, String(to)),
};
export const marks = {
  get: <K extends keyof Marks>(key: K): Marks[K] | null =>
    JSON.parse(session.getItem(PREFIX + key) ?? "null"),
  set: <K extends keyof Marks>(key: K, value: Marks[K] | null) =>
    value === null
      ? session.removeItem(PREFIX + key)
      : session.setItem(PREFIX + key, JSON.stringify(value)),
};

const entries = (storage: Storage) =>
  Object.fromEntries(
    Object.entries({ ...storage }).filter(([key]) => !key.startsWith(PREFIX)),
  ) as Record<string, string>;
export const readStorages = (): Storages => ({
  local: entries(localStorage),
  session: entries(sessionStorage),
});

const storage = (kept: Map<string, string>): Storage => {
  const own = {
    getItem: (key: string) => kept.get(String(key)) ?? null,
    setItem: (key: string, value: string) => {
      kept.set(String(key), String(value));
    },
    removeItem: (key: string) => {
      kept.delete(String(key));
    },
    clear: () => kept.clear(),
    key: (i: number) => [...kept.keys()][i] ?? null,
  };
  return new Proxy(Object.create(Storage.prototype) as Storage, {
    get: (_, key) =>
      key === "length"
        ? kept.size
        : typeof key === "symbol"
          ? undefined
          : key in own
            ? own[key as keyof typeof own]
            : kept.get(key),
    set: (_, key, value) => {
      kept.set(String(key), String(value));
      return true;
    },
    has: (_, key) => key in own || kept.has(String(key)),
    deleteProperty: (_, key) => {
      kept.delete(String(key));
      return true;
    },
    ownKeys: () => [...kept.keys()],
    getOwnPropertyDescriptor: (_, key) =>
      kept.has(String(key))
        ? {
            value: kept.get(String(key)),
            writable: true,
            enumerable: true,
            configurable: true,
          }
        : undefined,
  });
};
/** このページの保存領域を仮の物に替える。本人の保存領域は読みも書きもしない */
export const pretend = (
  local: Map<string, string>,
  session: Map<string, string>,
) => {
  for (const [name, kept] of [
    ["localStorage", local],
    ["sessionStorage", session],
  ] as const)
    Object.defineProperty(window, name, {
      configurable: true,
      value: storage(kept),
    });
};
