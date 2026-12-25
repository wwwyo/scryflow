// 本物の画面と俯瞰を行き来する所。
import { boardOf } from "./board.ts";
import { Files } from "./design.ts";
import { el, find, front, hitIn, reopen, sleep, spotOf, TAG, within } from "./dom.ts";
import { flowsOf, placeOf, sceneId, titlesTo, wayTo } from "./flows.ts";
import { differ, gridOf } from "./grid.ts";
import { drawNotes } from "./notes.ts";
import { Overview } from "./overview.ts";
import { Page, shortcut } from "./page.ts";
import { Panel } from "./panel.ts";
import { Pointing, type Hit, type Stage } from "./pointing.ts";
import { run } from "./run.ts";
import { show } from "./snapshot.ts";
import { frames, get, judge, marks, prune, put, verdicts } from "./store.ts";
import { button, tool } from "./ui.ts";
import css from "./style.css?inline";
import type { Comment, Frame, Verdict } from "./types.ts";

/** これより小さい違い（時刻の字など）は、同じ画面とみなす */
const SAME = 0.003;
const alike = ({ grid, size }: Frame) => differ(grid, gridOf(), size) < SAME;

export function begin() {
  const host = document.createElement(TAG);
  const shadow = host.attachShadow({ mode: "open" });
  /** 画面をどう触るか。下の真ん中 */
  const modes = el("div", { className: "modes float", role: "toolbar", ariaLabel: "触り方" });
  /** フローの一覧。左 */
  const flowTools = el("div", { className: "tools" });
  const side = el("aside", { className: "side float", ariaLabel: "フロー" }, flowTools);
  /** コメントの一覧。右 */
  const noteTools = el("div", { className: "tools" });
  const noteList = el("div", { className: "body" });
  const notes = el("aside", { className: "side right float", ariaLabel: "コメント", hidden: true }, noteTools);
  const said = el("div", { className: "note float", role: "status", hidden: true });

  const mark = marks.get("restore");
  const restore = mark?.url === location.href ? mark : null;
  if (!restore) { marks.set("restore", null); marks.set("now", null); }
  const frame = restore ? get(restore.id) : Promise.resolve(undefined);

  // アプリより先に受け取り、debug mode への操作をアプリに渡さない
  window.addEventListener("keydown", (e) => {
    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    const [first] = e.composedPath();
    const typing = first instanceof HTMLElement && first.matches("input, textarea, select");
    if (e.key === "Escape") {
      const back = pointing.back();
      if (!back && !overview) return;
      stop();
      if (back) return;
      if (panel.chosen) panel.choose(null); else close();
      return;
    }
    const zoom = overview && !typing && !e.metaKey && !e.ctrlKey ? { "+": 1.25, "=": 1.25, "-": 0.8, "0": 0 }[e.key] : undefined;
    if (zoom !== undefined) {
      stop();
      if (zoom) overview?.zoom(zoom); else overview?.whole();
      return;
    }
    const asked = shortcut(e);
    if (!asked) return;
    stop();
    if (page.restoring) return;
    if (asked === "comment") pointing.turn(!pointing.on);
    else if (asked === "panel") fold("board");
    else if (overview) close();
    else void look();
  }, true);
  for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "keydown", "keyup", "input", "change"]) host.addEventListener(type, (e) => e.stopPropagation());
  for (const bar of [flowTools, noteTools, modes]) bar.addEventListener("mousedown", (e) => e.preventDefault());

  const page = new Page(restore && { storages: restore.storages, frame });
  let overview: Overview | null = null;
  let told = "";
  let judged = new Map<string, Verdict>();
  let running: string | null = null;

  // ---- 左右の欄
  const wide = () => innerWidth > 760;
  const opened = (which: "board" | "notes") => marks.get(which) ?? (wide() && (which === "board" ? Boolean(overview) : files.comments.length > 0));
  /** 右の欄は、コメントに用がある時だけ */
  const noting = () => Boolean(overview) || pointing.on;
  const inset = () => ({ left: wide() && opened("board") ? side.offsetWidth + 10 : 0, right: wide() && noting() && opened("notes") ? notes.offsetWidth + 10 : 0 });
  function fold(which: "board" | "notes", open = !opened(which)) {
    marks.set(which, open);
    // 狭い画面では、左右のどちらか1つだけ開く
    if (open && !wide()) marks.set(which === "board" ? "notes" : "board", false);
    render();
    if (panel.chosen) aimed(); else overview?.whole();
  }

  /** 本物の画面で、要素を指す */
  const hit = (node: Element): Hit => ({ ...spotOf(node, location.pathname), state: marks.get("now"), scale: 1, box: node.getBoundingClientRect() });
  const live: Stage = {
    pick: (x, y) => { const node = hitIn(document, x, y); return node && hit(node); },
    sweep: (area) => within(document, area).map(hit),
    boxes: (spot) => {
      const node = spot.page === location.pathname ? find(spot.at) : null;
      const box = node?.checkVisibility() ? node.getBoundingClientRect() : null;
      return box?.width ? [box] : [];
    },
  };
  const files = new Files(() => { render(); if (overview) void draw().then(() => { aimed(); return flow(); }); });
  const pointing = new Pointing({
    stage: () => overview ?? live,
    comments: () => files.comments,
    screen: (id) => { const at = placeOf(files.features, id); return at ? { screen: titlesTo(at), file: at.feature.id } : {}; },
    send: (change) => files.comment(change),
    turned: () => { host.toggleAttribute("data-pointing", pointing.on); render(); },
    wheel: (e) => { if (overview) overview.wheel(e); else scrollBy({ left: e.deltaX, top: e.deltaY, behavior: "instant" }); },
    edge: () => innerWidth - inset().right,
  });
  const panel: Panel = new Panel({
    files,
    verdict: (id) => judged.get(id),
    running: () => running,
    now: () => marks.get("now"),
    run: (id) => void flow([id]),
    plan: (plan) => files.plan(plan),
    chose: () => aimed(),
    show: async (id) => {
      if (overview) { overview.one(id); return; }
      const to = await get(id);
      if (to) open(to); else say("まだ流していない画面です");
    },
  });
  shadow.append(el("style", {}, css), side, notes, modes, said, pointing.root);

  /** 選んでいるフローか、全体が見える所へ動かす */
  function aimed() {
    const chosen = flowsOf(files.features).find(({ id }) => id === panel.chosen);
    const ids = chosen ? new Set(wayTo(chosen).map(({ id }) => id)) : null;
    overview?.focus(ids);
    if (ids) overview?.gather(ids); else overview?.whole();
  }
  function read(comment: Comment) {
    const [first] = comment.places;
    if (first && overview) overview.bring(first, first.state);
    else if (first) find(first.at)?.scrollIntoView({ block: "center", behavior: "instant" });
    pointing.read(comment);
  }

  /** その画面の本物を開く。保存領域は仮の物なので、本人の物は変わらない */
  function open(to: Frame) {
    marks.set("restore", { id: to.id, url: to.opened, storages: to.storages });
    marks.set("now", to.id);
    history.replaceState(null, "", to.opened);
    reopen();
  }
  /** 残した返事をやめて、今のデータで開き直す */
  function leave() {
    for (const key of ["restore", "now"] as const) marks.set(key, null);
    history.scrollRestoration = "auto";
    reopen();
  }

  // ---- フローを流す
  let turn = 0;
  /** 指定が無ければ、まだ流していない物と、書き換わった物だけ流す */
  async function flow(asked?: string[]) {
    if (files.wrong) return;
    const mine = ++turn;
    const all = files.features.flatMap(({ of, flows }) => flows.map((x) => ({ flow: x, of })));
    await prune(new Set(all.flatMap(({ flow: x }) => x.screens.map((_, k) => sceneId(x, k)))), new Set(all.map(({ flow: x }) => x.id)));
    judged = new Map((await verdicts()).map((x) => [x.id, x]));
    const stale = asked ? all.filter(({ flow: x }) => asked.includes(x.id)) : all.filter(({ flow: x, of }) => judged.get(x.id)?.of !== of);
    for (const { flow: { id }, flow: each, of } of stale) {
      if (mine !== turn) return;
      running = id;
      panel.draw();
      const verdict: Verdict = { id, of, made: Date.now(), ...await run(shadow, wayTo(each), Boolean(asked), (scene, shot) => put({ ...shot, id: scene })) };
      await judge(verdict);
      await draw();
    }
    if (mine !== turn) return;
    running = null;
    panel.draw();
  }

  async function draw() {
    judged = new Map((await verdicts()).map((x) => [x.id, x]));
    if (overview) {
      const shots = new Map((await frames()).map((x) => [x.id, x]));
      overview?.draw(boardOf(files.features, shots, judged, marks.get("now"), { w: innerWidth, h: innerHeight }));
    }
    panel.draw();
  }
  async function look() {
    await files.ready;
    if (overview) return;
    overview = new Overview({
      open: async (to) => {
        await overview?.into(to.id);
        if (to.id === marks.get("now")) close(); else open(to);
      },
      fork: (id) => { const from = placeOf(files.features, id); if (!from) return; if (!opened("board")) fold("board"); panel.ask(from); },
      bare: (id) => { const at = placeOf(files.features, id); if (at) panel.choose(at.flow.id); },
      inset,
    });
    // 俯瞰で開いた左の欄は、画面に移っても出したままにする
    if (marks.get("board") === null && wide()) marks.set("board", true);
    shadow.insertBefore(overview.root, side);
    overview.root.focus({ preventScroll: true });
    render();
    await draw();
    const began = overview.start(marks.get("now"));
    if (panel.chosen) aimed(); else overview.whole(!began);
    await flow();
  }
  function close() {
    overview?.root.remove();
    overview = null;
    pointing.close();
    render();
  }

  let quiet = 0;
  function say(text: string) {
    told = text;
    render();
    clearTimeout(quiet);
    quiet = window.setTimeout(() => { told = ""; render(); }, 2400);
  }
  function render() {
    const words = told || (pointing.on ? "要素を押すか、ドラッグで囲んでください。⇧ で足せます" : "");
    said.hidden = !words;
    said.replaceChildren(words);
    const [board, list] = [opened("board"), opened("notes")];
    side.classList.toggle("open", board);
    // 左の欄は出したままにするので、アプリを右へ寄せて隠さない
    const pushed = `${wide() && board ? 314 : 0}px`;
    document.documentElement.style.marginLeft = pushed === "0px" ? "" : pushed;
    host.style.setProperty("--pushed", pushed);
    flowTools.replaceChildren(
      tool("panel", "フローの一覧", () => fold("board"), { key: "⌥R", expanded: board }),
      ...board ? [el("b", {}, "フロー"), tool("run", "全部流す", () => void flow(flowsOf(files.features).map(({ id }) => id))), tool("more", "新しいフロー", () => panel.ask())] : []);
    if (board) { if (!panel.root.isConnected) side.append(panel.root); panel.draw(); } else panel.root.remove();

    const left = files.comments.filter(({ done }) => !done).length;
    notes.hidden = !noting();
    notes.classList.toggle("open", list);
    noteTools.replaceChildren(...list ? [el("b", {}, "コメント")] : left ? [el("small", {}, String(left))] : [], tool("panel", "コメントの一覧", () => fold("notes"), { expanded: list, className: "flip" }));
    if (list) { if (!noteList.isConnected) notes.append(noteList); drawNotes(noteList, files.comments, read); } else noteList.remove();

    modes.replaceChildren(
      overview ? tool("hand", "図を動かす", () => pointing.turn(false), { pressed: !pointing.on }) : tool("cursor", "触る", () => pointing.turn(false), { pressed: !pointing.on }),
      tool("comment", "コメント", () => pointing.turn(true), { key: "⌥C", pressed: pointing.on }),
      el("span", { className: "bar" }),
      tool("board", overview ? "触っていた画面に戻る" : "俯瞰", () => { if (overview) close(); else void look(); }, { key: "⌥V", expanded: Boolean(overview) }),
      ...restore ? [tool("again", "今のデータで開き直す", () => leave())] : []);
  }

  async function start() {
    const stay = () => { front(host); requestAnimationFrame(stay); };
    stay();
    render();
    const cover = el("div", { className: "cover" });
    if (restore) shadow.append(cover);
    const to = await frame;
    if (to) show(cover, to);
    const skipped = await page.replay();
    if (to) {
      const same = !inset().left && to.size.w === innerWidth && to.size.h === innerHeight;
      // 遅れて変わる所があるので、少し待つ
      for (let i = 0; i < 10 && same && !alike(to); i++) await sleep(50);
      if (skipped) say(`押す所が見つからない操作が ${skipped} つありました`);
      else if (same && !alike(to)) say("写した時と違う所があります");
    }
    cover.remove();
    render();
  }
  /** 左の欄に、今の画面と前に流した結果を出す */
  async function list() {
    await files.ready;
    const at = placeOf(files.features, marks.get("now"));
    if (at) panel.choose(at.flow.id);
    await draw();
  }
  void start();
  void list();
}
