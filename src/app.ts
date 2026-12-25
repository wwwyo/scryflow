// 本物の画面と俯瞰を行き来する所。
import { boardOf } from "./board.ts";
import { Files } from "./design.ts";
import { el, find, front, hitIn, reopen, sleep, spotOf, TAG, within } from "./dom.ts";
import { flowsOf, placeOf, sceneId, titlesTo, wayTo } from "./flows.ts";
import { differ, gridOf } from "./grid.ts";
import { needsOf } from "./markdown.ts";
import { Overview } from "./overview.ts";
import { Page, shortcut } from "./page.ts";
import { Panel, shown } from "./panel.ts";
import { Pointing, type Hit, type Stage } from "./pointing.ts";
import { run } from "./run.ts";
import { show } from "./snapshot.ts";
import { frames, get, judge, marks, prune, put, verdicts } from "./store.ts";
import { tool } from "./ui.ts";
import css from "./style.css?inline";
import type { Comment, Frame, Mode, Verdict } from "./types.ts";

/** これより小さい違い（時刻の字など）は、同じ画面とみなす */
const SAME = 0.003;
const alike = ({ grid, size }: Frame) => differ(grid, gridOf(), size) < SAME;

export function begin() {
  const host = document.createElement(TAG);
  const shadow = host.attachShadow({ mode: "open" });
  /** 今のモードでする事。下の真ん中 */
  const bar = el("div", { className: "modes float", role: "toolbar", ariaLabel: "Tools" });
  /** モードと、フローの一覧。左 */
  const tools = el("div", { className: "tools" });
  const side = el("aside", { className: "side float", ariaLabel: "Flows" }, tools);
  /** コメントの一覧。書いている間だけ右に出る */
  const list = el("div", { className: "body" });
  const notes = el("aside", { className: "side right open float", ariaLabel: "Comments", hidden: true }, list);
  const said = el("div", { className: "note float", role: "status", hidden: true });

  const mark = marks.get("restore");
  const restore = mark?.url === location.href ? mark : null;
  // 1回だけ戻す。読み込み直すと、今のデータの画面になる
  marks.set("restore", null);
  if (!restore) marks.set("now", null);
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
      close();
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
    if (asked === "comment") { if (mode() === "tests") turn("requirements"); pointing.turn(!pointing.on); }
    else if (asked === "panel") fold();
    else if (overview) close();
    else void look();
  }, true);
  for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "keydown", "keyup", "input", "change"]) host.addEventListener(type, (e) => e.stopPropagation());
  for (const each of [tools, bar]) each.addEventListener("mousedown", (e) => e.preventDefault());

  const page = new Page(restore && { storages: restore.storages, frame });
  let overview: Overview | null = null;
  let told = "";
  let judged = new Map<string, Verdict>();
  let running: string | null = null;

  const mode = (): Mode => marks.get("mode") ?? "requirements";
  function turn(to: Mode) {
    marks.set("mode", to);
    pointing.turn(false);
    void draw();
  }
  // ---- 左右の欄。アプリの上に浮かせる
  const wide = () => innerWidth > 760;
  const opened = () => marks.get("board") ?? (wide() && Boolean(overview));
  const inset = () => ({ left: wide() && opened() ? side.offsetWidth + 10 : 0, right: wide() && !notes.hidden ? notes.offsetWidth + 10 : 0 });
  function fold() {
    marks.set("board", !opened());
    render();
  }

  /** 本物の画面で、要素を指す */
  const hit = (node: Element): Hit => ({ ...spotOf(node, location.pathname), state: marks.get("now"), scale: 1, box: node.getBoundingClientRect() });
  const live: Stage = {
    pick: (x, y) => { const node = hitIn(document, x, y); return node && hit(node); },
    sweep: (area) => within(document, area).map(hit),
    boxes: (spot, state) => {
      if (!spot.at.length) return state === marks.get("now") ? [new DOMRect(0, 0, innerWidth, innerHeight)] : [];
      const node = spot.page === location.pathname ? find(spot.at) : null;
      const box = node?.checkVisibility() ? node.getBoundingClientRect() : null;
      return box?.width ? [box] : [];
    },
  };
  const files = new Files((fresh) => { render(); if (overview && fresh) void draw().then(() => flow()); });
  const pointing = new Pointing({
    stage: () => overview ?? live,
    comments: () => mode() === "requirements" ? files.comments : [],
    blank: () => Boolean(overview),
    screen: (id) => {
      const at = placeOf(files.features, id);
      if (at) return { screen: titlesTo(at), file: at.feature.id };
      // 俯瞰の余白なら、出しているフローへのコメント
      const flow = overview && !id ? current() : undefined;
      const feature = files.features.find(({ flows }) => flows.some((x) => x.id === flow?.id));
      return flow && feature ? { screen: [feature.title, ...flow.path], file: feature.id } : {};
    },
    send: (change) => files.comment(change),
    turned: () => { host.toggleAttribute("data-pointing", pointing.on); render(); },
    wheel: (e) => { if (overview) overview.wheel(e); else scrollBy({ left: e.deltaX, top: e.deltaY, behavior: "instant" }); },
    edge: () => innerWidth - inset().right,
  });
  const panel: Panel = new Panel({
    files, mode,
    verdict: (id) => judged.get(id),
    running: () => running,
    now: () => marks.get("now"),
    chose: () => void draw().then(() => overview?.whole()),
    show: async (id) => {
      if (overview) { overview.one(id); return; }
      const to = await get(id);
      if (to) open(to); else unbuilt();
    },
  });
  shadow.append(el("style", {}, css), side, notes, bar, said, pointing.root);

  /** 俯瞰に出すフロー。選んでいなければ、いちばん上の物 */
  function current() {
    const all = flowsOf(shown(files.features, mode()));
    return all.find(({ id }) => id === panel.chosen) ?? all[0];
  }
  async function read(comment: Comment) {
    const [first] = comment.places;
    const at = overview && placeOf(files.features, first?.state ?? null);
    // 出しているフローに無い画面なら、その画面のフローに替える
    if (at && first?.state && !overview?.has(first.state)) { panel.choose(at.flow.id); await draw(); }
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
  // ---- フローを流す
  let round = 0;
  /** 指定が無ければ、まだ流していない物と、書き換わった物だけ流す */
  async function flow(asked?: string[]) {
    if (files.wrong) return;
    const mine = ++round;
    const all = files.features.flatMap(({ of, flows }) => flows.map((x) => ({ flow: x, of })));
    await prune(new Set(all.flatMap(({ flow: x }) => x.screens.map((_, k) => sceneId(x, k)))), new Set(all.map(({ flow: x }) => x.id)));
    judged = new Map((await verdicts()).map((x) => [x.id, x]));
    const stale = asked ? all.filter(({ flow: x }) => asked.includes(x.id)) : all.filter(({ flow: x, of }) => judged.get(x.id)?.of !== of);
    // 見ているフローから流す
    stale.sort((a, b) => Number(b.flow.id === panel.chosen) - Number(a.flow.id === panel.chosen));
    for (const { flow: { id }, flow: each, of } of stale) {
      if (mine !== round) return;
      running = id;
      render();
      const verdict: Verdict = { id, of, made: Date.now(), wrong: await run(shadow, wayTo(each), Boolean(asked), (scene, shot) => put({ ...shot, id: scene })) };
      await judge(verdict);
      await draw();
    }
    if (mine !== round) return;
    running = null;
    render();
  }

  async function draw() {
    judged = new Map((await verdicts()).map((x) => [x.id, x]));
    if (overview) {
      const shots = new Map((await frames()).map((x) => [x.id, x]));
      const [flow, tests] = [current(), mode() === "tests"];
      const feature = files.features.find(({ flows }) => flows.some((x) => x.id === flow?.id));
      if (flow) overview?.draw(boardOf(flow, shots, tests ? judged.get(flow.id) : undefined, marks.get("now"), { w: innerWidth, h: innerHeight }, tests ? undefined : needsOf(files.docs[feature?.id ?? ""] ?? "")));
    }
    render();
  }
  async function look() {
    await files.ready;
    if (overview) return;
    overview = new Overview({
      open: async (to) => {
        await overview?.into(to.id);
        if (to.id === marks.get("now")) close(); else open(to);
      },
      bare: unbuilt,
      inset,
    });
    // 俯瞰で開いた左の欄は、画面に移っても出したままにする
    if (marks.get("board") === null && wide()) marks.set("board", true);
    shadow.insertBefore(overview.root, side);
    shadow.insertBefore(overview.corner, bar);
    overview.root.focus({ preventScroll: true });
    render();
    const first = current();
    if (first && first.id !== panel.chosen) panel.choose(first.id);
    await draw();
    const began = overview.start(marks.get("now"));
    overview.whole(!began);
    await flow();
  }
  function close() {
    overview?.root.remove();
    overview?.corner.remove();
    overview = null;
    pointing.close();
    render();
  }

  const unbuilt = () => say("This screen isn’t built yet");
  let quiet = 0;
  function say(text: string) {
    told = text;
    render();
    clearTimeout(quiet);
    quiet = window.setTimeout(() => { told = ""; render(); }, 2400);
  }
  /** 押している間に描き直すと、押した物が入れ替わって click が届かない。離すまで待つ */
  let [pressing, late] = [false, false];
  shadow.addEventListener("pointerdown", () => { pressing = true; }, true);
  for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, () => setTimeout(() => {
    pressing = false;
    if (late) render();
  }), true);
  function render() {
    late = pressing;
    if (late) return;
    said.hidden = !told;
    said.replaceChildren(told);
    const [board, tests] = [opened(), mode() === "tests"];
    side.classList.toggle("open", board);
    const pick = (to: Mode, name: string) => { const each = el("button", { type: "button", onclick: () => turn(to) }, name); each.ariaPressed = String(mode() === to); return each; };
    tools.replaceChildren(
      tool("panel", board ? "Hide" : "Flows", fold, { key: "⌥R", expanded: board }),
      ...board ? [el("div", { className: "switch", role: "group", ariaLabel: "Mode" }, pick("requirements", "Requirements"), pick("tests", "Tests"))] : []);
    if (board) { if (!panel.root.isConnected) side.append(panel.root); panel.draw(); } else panel.root.remove();

    notes.hidden = !pointing.on || !files.comments.length;
    list.replaceChildren(el("ol", {}, ...files.comments.map((note, i) => {
      const last = note.replies?.at(-1);
      const row = el("button", { type: "button", className: "comment", onclick: () => void read(note) }, el("i", {}, String(i + 1)), el("span", {}, note.text, ...last ? [el("small", {}, last.text)] : []));
      row.classList.toggle("done", Boolean(note.done));
      return el("li", {}, row);
    })));

    bar.replaceChildren(
      ...tests ? [tool("run", "Run", () => void flow(flowsOf(files.features).map(({ id }) => id)), { named: true })]
        : [tool("comment", "Comment", () => pointing.turn(!pointing.on), { key: "⌥C", pressed: pointing.on, named: true })],
      tool(overview ? "cursor" : "board", overview ? "Back to app" : "Overview", () => { if (overview) close(); else void look(); }, { key: "⌥V", named: true }));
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
      const same = to.size.w === innerWidth && to.size.h === innerHeight;
      // 遅れて変わる所があるので、少し待つ
      for (let i = 0; i < 10 && same && !alike(to); i++) await sleep(50);
      if (skipped) say(`${skipped} step(s) couldn’t be replayed`);
      else if (same && !alike(to)) say("This screen has changed since the last run");
    }
    cover.remove();
    render();
  }
  /** 左の欄に、今の画面と前に流した結果を出す */
  async function flows() {
    await files.ready;
    const at = placeOf(files.features, marks.get("now"));
    if (at) panel.choose(at.flow.id);
    await draw();
  }
  void start();
  void flows();
}
