// アプリを触ると、画面が変わった所が自動で記録される → 俯瞰で並べて見る → 枠を押して、その状態の本物に戻る。
import { Files } from "./design.ts";
import { el, find, front, hitIn, reopen, sleep, spotOf, TAG } from "./dom.ts";
import { gridOf } from "./grid.ts";
import { Overview } from "./overview.ts";
import { Page, shortcut } from "./page.ts";
import { Panel } from "./panel.ts";
import { Pointing, type Stage } from "./pointing.ts";
import { alike, Recorder } from "./recorder.ts";
import { edited } from "./reply.ts";
import { shoot, show } from "./snapshot.ts";
import { clear, get, marks, put, readStorages, remove, states, writeStorages } from "./store.ts";
import { button, tool } from "./ui.ts";
import css from "./style.css?inline";
import type { Frame } from "./types.ts";

const host = document.createElement(TAG);
const shadow = host.attachShadow({ mode: "open" });
/** 本物の画面でも俯瞰でも、同じ場所にある帯 */
const bar = el("div", { className: "modes float" });
const note = el("div", { className: "note float", role: "status", hidden: true });


const mark = marks.get("restore");
const restore = mark?.url === location.href ? mark : null;
if (!restore) marks.set("restore", null);
const frame = restore ? get(restore.id) : Promise.resolve(undefined);


// 操作の記録より先に受け取り、debug mode への操作を記録にもアプリにも渡さない
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !shadow.querySelector("dialog[open]")) {
    const back = pointing.back();
    if (!back && !overview) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!back) close();
    return;
  }
  const zoom = overview && !(e.composedPath()[0] instanceof HTMLElement && (e.composedPath()[0] as HTMLElement).matches("input, textarea, select")) && !e.metaKey && !e.ctrlKey ? { "+": 1.25, "=": 1.25, "-": 0.8, "0": 0 }[e.key] : undefined;
  if (zoom !== undefined) {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (zoom) overview?.zoom(zoom); else overview?.whole();
    return;
  }
  const asked = shortcut(e);
  if (!asked) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (page.restoring) return;
  if (asked === "comment") comment();
  else if (asked === "panel") fold();
  else if (overview) close();
  else void look();
}, true);
for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "keydown", "keyup", "input", "change"]) host.addEventListener(type, (e) => e.stopPropagation());
bar.addEventListener("mousedown", (e) => e.preventDefault());

const page = new Page(host, restore && { storages: restore.storages, frame });
const recorder = new Recorder(page, () => void render());
let overview: Overview | null = null;
let panel: Panel | null = null;
let told = "";

/** 本物の画面で、要素を指す */
const live: Stage = {
  pick: (x, y) => {
    const node = hitIn(document, x, y);
    return node && { ...spotOf(node, location.pathname), state: marks.get("now")?.id ?? null, box: node.getBoundingClientRect() };
  },
  boxes: (spot) => {
    const node = spot.page === location.pathname ? find(spot.at) : null;
    const box = node?.checkVisibility() ? node.getBoundingClientRect() : null;
    return box?.width ? [box] : [];
  },
  count: (spot) => spot.page === location.pathname && find(spot.at)?.checkVisibility() ? 1 : 0,
  steps: () => page.take().steps.map(({ label }) => label),
};
const files = new Files(() => { panel?.draw(); });
const pointing = new Pointing({
  stage: () => overview ?? live,
  comments: () => files.now.comments,
  send: (change) => files.comment(change),
  turned: () => { host.toggleAttribute("data-pointing", Boolean(pointing.mode)); void render(); },
  wheel: (e) => { if (overview) overview.wheel(e); else scrollBy({ left: e.deltaX, top: e.deltaY, behavior: "instant" }); },
});
shadow.append(el("style", {}, css), bar, note, pointing.root);

const comment = () => pointing.turn(pointing.mode ? null : { kind: "comment" });
/** 左の欄を出し入れする。俯瞰と本物の画面で、別々に覚える */
function fold(open = !panel) {
  marks.set(overview ? "board" : "live", open);
  settle();
  overview?.whole();
}
function settle() {
  const open = marks.get(overview ? "board" : "live") ?? Boolean(overview && innerWidth > 760);
  if (open === Boolean(panel)) { panel?.draw(); return; }
  panel?.root.remove();
  panel = open ? new Panel({
    files, pointing, stage: () => overview ?? live, close: () => fold(false),
    bring: (spot, state) => { if (overview) overview.bring(spot, state); else if (spot.page === location.pathname) find(spot.at)?.scrollIntoView({ block: "center", behavior: "smooth" }); },
  }) : null;
  if (panel) shadow.insertBefore(panel.root, bar);
  else pointing.lit = [];
  void render();
}

/** その状態の本物を開く。retake があれば、撮り直して次へ進む */
function open(to: Frame, retake: string[] = []) {
  if (!marks.get("before")) marks.set("before", readStorages());
  marks.set("restore", { id: to.id, url: to.opened, storages: to.storages, retake });
  marks.set("now", { id: to.id, since: [] });
  history.replaceState(null, "", to.opened);
  reopen();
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
  reopen();
}

async function look(start?: "whole") {
  await recorder.flush();
  const frames = (await Promise.all((await states()).map(({ id }) => get(id)))).filter((x) => x !== undefined);
  const now = marks.get("now")?.id ?? null;
  overview?.root.remove();
  overview = new Overview({
    open: async (to) => {
      await overview?.into(to.id);
      if (to.id === now) close();
      else open(to);
    },
    close,
    inset: () => panel && innerWidth > 760 ? panel.root.offsetWidth + 10 : 0,
    remove: async (gone) => {
      await remove(gone);
      if (now === gone.id) marks.set("now", gone.link ? { id: gone.link.from, since: [] } : null);
      await look("whole");
    },
    clear: async () => {
      await clear();
      marks.set("now", null);
      if (restore) { leave(); return; }
      close();
      await recorder.arrive();
    },
    edit: async (from, edit) => {
      const next: Frame = { ...from, id: crypto.randomUUID(), made: Date.now(), link: { from: from.id, kind: "reply", label: edit.label }, exchanges: edited(from.exchanges, edit) };
      await put(next);
      await retake([next.id]);
    },
    shown: () => panel?.draw(),
    retake: () => void retake(frames.map(({ id }) => id)),
  });
  shadow.insertBefore(overview.root, bar);
  overview.root.focus({ preventScroll: true });
  settle();
  overview.draw({ frames, now });
  void render();
  if (start || !now) { overview.whole(true); return; }
  overview.from(now);
  overview.whole();
}
function close() {
  overview?.root.remove();
  overview = null;
  settle();
  void render();
}

let quiet = 0;
function say(text: string) {
  told = text;
  void render();
  clearTimeout(quiet);
  quiet = window.setTimeout(() => { told = ""; void render(); }, 1600);
}
async function render() {
  const count = (await states()).length;
  const words = pointing.mode ? pointing.mode.kind === "comment" ? "コメントする要素を押してください" : "要件とつなぐ要素を押してください" : told || (restore ? "残した返事で動いています" : "");
  const act = pointing.mode ? button("やめる", () => pointing.turn(null)) : restore && !told ? button("今のデータに戻す", leave) : null;
  note.hidden = !words;
  note.replaceChildren(words, ...act ? [act] : []);
  const view = (name: string, on: boolean, go: () => void) => { const root = button(name, () => { if (!on) go(); }); root.ariaPressed = String(on); return root; };
  bar.replaceChildren(
    tool("panel", "要件とコメントの欄", () => fold(), { key: "⌥R", expanded: Boolean(panel) }),
    tool("cursor", "触る", () => pointing.turn(null), { pressed: !pointing.mode }),
    tool("comment", "コメント", comment, { key: "⌥C", pressed: pointing.mode?.kind === "comment" }),
    el("div", { className: "views", role: "group", ariaLabel: "見方" }, view("本物", !overview, close), view(`俯瞰 ${count || ""}`, Boolean(overview), () => void look())));
}

async function start() {
  const stay = () => { front(host); requestAnimationFrame(stay); };
  stay();
  const cover = el("div", { className: "cover" });
  if (restore) shadow.append(cover);
  const to = await frame;
  if (to) show(cover, to);
  const skipped = await page.replay();
  const [retaken, ...rest] = restore?.retake ?? [];
  if (restore && retaken && to) {
    await put({ ...to, ...page.take(), ...shoot(), grid: gridOf() });
    if (rest.length) { await retake(rest); return; }
    marks.set("restore", { ...restore, retake: [] });
  } else if (to) {
    // 遅れて変わる所があるので、少し待つ
    for (let i = 0; i < 10 && !alike(to); i++) await sleep(50);
    const size = to.size.w === innerWidth && to.size.h === innerHeight;
    if (skipped) say(`押す所が見つからない操作が ${skipped} つありました`);
    else if (size && !alike(to)) say("残した時と違う所があります");
  } else await recorder.arrive();
  cover.remove();
  await render();
  settle();
  if (retaken) await look("whole");
}
void start();
