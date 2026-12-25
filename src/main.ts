// 触る → この状態を残す → 俯瞰で並べる → 枠を押して、その状態の本物に戻る。
import { el, sleep, TAG } from "./dom.ts";
import { Overview } from "./overview.ts";
import { Page, shortcut } from "./page.ts";
import { edited } from "./reply.ts";
import { lookOf, shoot, show } from "./snapshot.ts";
import { all, get, marks, put, readStorages, remove, writeStorages } from "./store.ts";
import css from "./style.css?inline";
import type { Frame } from "./types.ts";

const LIVE = "live";
const host = document.createElement(TAG);
const shadow = host.attachShadow({ mode: "open" });
const dock = el("div", { className: "dock" });
shadow.append(el("style", {}, css), dock);

const mark = marks.get("restore");
const restore = mark?.url === location.href ? mark : null;
if (!restore) marks.set("restore", null);
const frame = restore ? get(restore.id) : Promise.resolve(undefined);
// 操作の記録より先に受け取り、debug mode への操作を記録にもアプリにも渡さない
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && overview && !shadow.querySelector("dialog[open]")) { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
  const asked = shortcut(e);
  if (!asked) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (page.restoring) return;
  if (asked === "keep") void keep();
  else if (overview) close();
  else void look();
}, true);
for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "keydown", "keyup"]) host.addEventListener(type, (e) => e.stopPropagation());
dock.addEventListener("mousedown", (e) => e.preventDefault());

const page = new Page(host, restore && { storages: restore.storages, frame });
let overview: Overview | null = null;
let told = "";

/** その状態の本物を開く。retake があれば、撮り直して次へ進む */
function open(to: Frame, retake: string[] = []) {
  if (!marks.get("before")) marks.set("before", readStorages());
  marks.set("restore", { id: to.id, url: to.opened, storages: to.storages, retake });
  marks.set("now", { id: to.id, cause: null });
  history.replaceState(null, "", to.opened);
  location.reload();
}
async function retake(ids: string[]) {
  const [first, ...rest] = ids;
  const next = first && await get(first);
  if (next) open(next, [next.id, ...rest]);
}
/** 残した返事をやめて、今のデータで開き直す */
function leave() {
  const before = marks.get("before");
  if (before) writeStorages(before);
  for (const key of ["before", "restore", "now"] as const) marks.set(key, null);
  history.scrollRestoration = "auto";
  location.reload();
}

/** 今の画面を、まだ残していない状態として組み立てる */
function current(): Frame {
  const now = marks.get("now");
  return {
    ...page.take(), ...shoot(), id: LIVE, made: Date.now(),
    link: now && { from: now.id, kind: "step", label: now.cause?.label ?? "開き直し", ...now.cause && { at: now.cause.at } },
  };
}
/** 今の画面が、いる状態のままなら、その状態 */
async function unchanged(live: Frame) {
  const now = marks.get("now");
  const at = now && await get(now.id);
  return at && at.url === live.url && at.look === live.look ? at : undefined;
}
async function keep() {
  const live = current();
  if (await unchanged(live)) { say("もう残してあります"); return; }
  const kept = { ...live, id: crypto.randomUUID() };
  await put(kept);
  marks.set("now", { id: kept.id, cause: null });
  say("残しました");
  if (overview) await look();
}

async function look(start?: "whole") {
  const live = current();
  const at = await unchanged(live);
  const kept = await all();
  overview?.root.remove();
  overview = new Overview({
    open: async (to) => {
      await overview?.into(to.id);
      if (to.id === (at?.id ?? LIVE)) close();
      else open(to);
    },
    keep, close,
    remove: async (gone) => {
      await remove(gone);
      if (marks.get("now")?.id === gone.id) marks.set("now", gone.link && { id: gone.link.from, cause: null });
      await look("whole");
    },
    edit: async (from, edit) => {
      const next: Frame = { ...from, id: crypto.randomUUID(), made: Date.now(), link: { from: from.id, kind: "reply", label: edit.label }, exchanges: edited(from.exchanges, edit) };
      await put(next);
      await retake([next.id]);
    },
    retake: () => void retake(kept.map(({ id }) => id)),
  }, at ? null : LIVE);
  shadow.append(overview.root);
  overview.root.focus({ preventScroll: true });
  overview.draw(at || !kept.length && start ? kept : [...kept, live]);
  if (start) { overview.whole(true); return; }
  overview.from(at?.id ?? LIVE);
  overview.whole();
}
function close() {
  overview?.root.remove();
  overview = null;
}

let quiet = 0;
function say(text: string) {
  told = text;
  void render();
  clearTimeout(quiet);
  quiet = window.setTimeout(() => { told = ""; void render(); }, 1600);
}
async function render() {
  const count = (await all()).length;
  const note = told || (restore ? "残した返事で動いています" : "");
  dock.replaceChildren(
    ...note ? [el("div", { className: "note float", role: "status" }, note, ...restore && !told ? [el("button", { type: "button", onclick: leave }, "今のデータに戻す")] : [])] : [],
    el("div", { className: "bar float" },
      el("button", { type: "button", className: "strong", title: "Alt+S", onclick: keep }, "この状態を残す"),
      el("button", { type: "button", title: "Alt+V", onclick: () => void look() }, `俯瞰 ${count || ""}`)));
}

/** 残した時と同じ見た目になったか。遅れて変わる所があるので、少し待つ */
async function alike({ look }: Frame) {
  for (let i = 0; i < 10; i++) {
    if (look === lookOf()) return true;
    await sleep(50);
  }
  return false;
}
async function start() {
  document.documentElement.append(host);
  const cover = el("div", { className: "cover" });
  if (restore) shadow.append(cover);
  const to = await frame;
  if (to) show(cover, to);
  const skipped = await page.replay();
  const [retaken, ...rest] = restore?.retake ?? [];
  if (restore && retaken && to) {
    await put({ ...to, ...page.take(), ...shoot() });
    if (rest.length) { await retake(rest); return; }
    marks.set("restore", { ...restore, retake: [] });
  } else if (to) {
    const size = to.size.w === innerWidth && to.size.h === innerHeight;
    if (skipped) say(`押す所が見つからない操作が ${skipped} つありました`);
    else if (size && !await alike(to)) say("残した時と違う所があります");
  }
  cover.remove();
  await render();
  if (retaken) await look("whole");
}
void start();
