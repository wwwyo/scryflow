// 本物の画面と俯瞰を行き来する所。
import { boardOf } from "./board.ts";
import { Files } from "./design.ts";
import { el, find, front, hitIn, reopen, sleep, spotOf, TAG, within } from "./dom.ts";
import { endOf, extended, isFlow, placeOf, trailOf, wayTo } from "./flows.ts";
import { Overview } from "./overview.ts";
import { Page, shortcut } from "./page.ts";
import { Panel, type Draft } from "./panel.ts";
import { Pointing, type Hit, type Stage } from "./pointing.ts";
import { alike, Recorder } from "./recorder.ts";
import { edited } from "./reply.ts";
import { redo, run } from "./run.ts";
import { show } from "./snapshot.ts";
import { get, judge, marks, prune, put, readStorages, remove, states, verdicts, writeStorages } from "./store.ts";
import { button, tool } from "./ui.ts";
import css from "./style.css?inline";
import type { Check, Feature, Frame, Verdict } from "./types.ts";

export function begin() {
  const host = document.createElement(TAG);
  const shadow = host.attachShadow({ mode: "open" });
  /** 画面をどう触るか。本物の画面でも俯瞰でも、下の真ん中の同じ場所にある */
  const modes = el("div", { className: "modes float", role: "toolbar", ariaLabel: "触り方" });
  /** 俯瞰の左上の、フローの一覧 */
  const tools = el("div", { className: "tools" });
  const side = el("aside", { className: "side float", ariaLabel: "フロー", hidden: true }, tools);
  const note = el("div", { className: "note float", role: "status", hidden: true });

  const mark = marks.get("restore");
  const restore = mark?.url === location.href ? mark : null;
  if (!restore) marks.set("restore", null);
  const frame = restore ? get(restore.id) : Promise.resolve(undefined);

  // 操作の記録より先に受け取り、debug mode への操作を記録にもアプリにも渡さない
  window.addEventListener("keydown", (e) => {
    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    const [first] = e.composedPath();
    const typing = first instanceof HTMLElement && first.matches("input, textarea, select");
    if (e.key === "Escape" && !shadow.querySelector("dialog[open]")) {
      const back = pointing.back();
      if (!back && !overview) return;
      stop();
      if (back) return;
      if (panel.chosen) panel.leave(); else close();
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
    if (asked === "comment") comment();
    else if (asked === "panel") { if (overview) fold(); }
    else if (overview) close();
    else void look();
  }, true);
  for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "keydown", "keyup", "input", "change"]) host.addEventListener(type, (e) => e.stopPropagation());
  for (const bar of [tools, modes]) bar.addEventListener("mousedown", (e) => e.preventDefault());

  const page = new Page(host, restore && { storages: restore.storages, frame });
  let overview: Overview | null = null;
  let told = "";
  let judged = new Map<string, Verdict>();
  let running: string | null = null;

  /** 本物の画面で、要素を指す */
  const hit = (node: Element): Hit => ({ ...spotOf(node, location.pathname), state: marks.get("now")?.id ?? null, scale: 1, box: node.getBoundingClientRect() });
  const live: Stage = {
    pick: (x, y) => { const node = hitIn(document, x, y); return node && hit(node); },
    sweep: (area) => within(document, area).map(hit),
    boxes: (spot) => {
      const node = spot.page === location.pathname ? find(spot.at) : null;
      const box = node?.checkVisibility() ? node.getBoundingClientRect() : null;
      return box?.width ? [box] : [];
    },
    steps: () => page.take().steps.map(({ label }) => label),
  };
  let drawn = "";
  const files = new Files(() => {
    panel.draw();
    const now = JSON.stringify(files.now.features);
    if (now === drawn) return;
    drawn = now;
    if (overview) void draw().then(() => { aimed(); return flow(); });
  });
  const recorder = new Recorder(page, async () => { await files.ready; return files.now.features; });
  const pointing = new Pointing({
    stage: () => overview ?? live,
    comments: () => files.now.comments,
    send: (change) => files.comment(change),
    turned: () => { host.toggleAttribute("data-pointing", Boolean(pointing.mode)); render(); },
    wheel: (e) => { if (overview) overview.wheel(e); else scrollBy({ left: e.deltaX, top: e.deltaY, behavior: "instant" }); },
  });
  const featureOf = (id: string) => files.now.features.find((x) => x.id === id);
  const flowOf = (feature: string, name: string) => featureOf(feature)?.flows.find((x) => x.name === name);
  const panel: Panel = new Panel({
    files,
    verdict: (id) => judged.get(id),
    running: () => running,
    run: (id) => void flow([id]),
    save: (feature) => files.save(feature),
    make, go,
    aim: (feature, name) => pointing.turn({ kind: "check", took: ({ spot, state, text }) => {
      const at = state ? placeOf(state) : null;
      const own = featureOf(feature);
      if (!own || at?.feature !== feature || at.flow !== name) { say("このフローの画面で押してください"); return; }
      const check: Check = { at: spot.at, label: spot.label, ...text && text.length <= 40 && { text } };
      const add = (sees: Check[] = []) => [...sees, check];
      void files.save({ ...own, flows: own.flows.map((x) => (x.name !== name ? x : at.k ? { ...x, steps: x.steps.map((step, i) => (i === at.k - 1 ? { ...step, sees: add(step.sees) } : step)) } : { ...x, sees: add(x.sees) })) });
      pointing.turn(null);
    } }),
    chose: () => aimed(),
    bring: (id, check) => {
      if (check) overview?.bring({ page: "", at: check.at, label: check.label }, id); else overview?.one(id);
    },
    ring: (id, check) => { pointing.lit = check ? [{ spot: { page: "", at: check.at, label: check.label }, state: id }] : []; },
    read: (comment) => { const [first] = comment.places; if (first) overview?.bring(first, first.state); pointing.read(comment); },
  });
  shadow.append(el("style", {}, css), side, modes, note, pointing.root);

  /** 選んでいるフローか、全体が見える所へ動かす */
  function aimed() {
    const { chosen } = panel;
    const feature = chosen && featureOf(chosen.feature);
    const way = feature && wayTo(feature, chosen.flow);
    const ids = way ? new Set(way.scenes.map(({ id }) => id)) : null;
    overview?.focus(ids);
    if (ids) overview?.gather(ids); else overview?.whole();
  }
  const comment = () => pointing.turn(pointing.mode ? null : { kind: "comment" });
  const opened = () => marks.get("board") ?? innerWidth > 760;
  /** 左の欄を出し入れする */
  function fold(open = !opened()) {
    marks.set("board", open);
    render();
    overview?.whole();
  }

  /** その状態の本物を開く */
  function open(to: Frame) {
    if (!marks.get("before")) marks.set("before", readStorages());
    marks.set("restore", { id: to.id, url: to.opened, storages: to.storages });
    marks.set("now", { id: to.id, since: [] });
    history.replaceState(null, "", to.opened);
    reopen();
  }
  /** 残した返事をやめて、今のデータで開き直す */
  function leave(url = location.href) {
    const before = marks.get("before");
    if (before) writeStorages(before);
    for (const key of ["before", "restore", "now"] as const) marks.set(key, null);
    history.scrollRestoration = "auto";
    history.replaceState(null, "", url);
    reopen();
  }

  // ---- フロー
  /** フローの終わりの画面を開き、続きを触って足す */
  async function go(feature: string, name: string) {
    const own = featureOf(feature);
    const target = flowOf(feature, name);
    const way = own && target && wayTo(own, name, endOf(target));
    if (!way) return;
    marks.set("making", { feature, flow: name });
    const last = way.scenes.at(-1);
    const to = last && await get(last.id);
    if (to) open(to); else leave(way.open);
  }
  async function make(draft: Draft, { name, feature, open: at }: { name: string; feature: string; open: string }, touch: boolean): Promise<string | null> {
    if (name.includes("/") || name.includes("#")) return "名前に / と # は使えません";
    const id = featureOf(feature)?.id ?? feature.replace(/[^\p{L}\p{N}_-]+/gu, "-");
    const own: Feature = featureOf(id) ?? { id, title: feature, flows: [] };
    if (own.flows.some((x) => x.name === name)) return "同じ名前のフローがあります";
    const start = draft.from ? { from: draft.from.flow, after: draft.from.after } : { open: draft.open && draft.steps ? draft.open : at };
    const saved = await files.save({ ...own, flows: [...own.flows, { name, start, ...draft.swap && { swap: draft.swap }, steps: draft.steps ?? [] }] });
    if (!saved) return "保存できませんでした。dev server が動いているか確かめてください";
    if (draft.used) { await spend(draft.used, id, name); await draw(); await flow(); }
    if (touch) await go(id, name); else panel.choose(id, name);
    return null;
  }
  /** フローにした記録を片付け、今の画面をフローの枠にする */
  async function spend(ids: string[], feature: string, name: string) {
    const [tip] = ids;
    const now = marks.get("now");
    const own = featureOf(feature);
    const end = own && wayTo(own, name)?.scenes.findLast(({ step }) => step?.kind !== "todo")?.id;
    for (const id of ids) {
      const all = await states();
      const gone = all.find((x) => x.id === id);
      if (!gone || all.some(({ link }) => link?.from === id)) break;
      await remove(gone);
    }
    if (now && end && now.id === tip) marks.set("now", { id: end, since: [] });
  }
  /** 触って作っていたフローに、した操作を足す */
  async function grow() {
    const making = marks.get("making");
    marks.set("making", null);
    const own = making && featureOf(making.feature);
    const target = making && flowOf(making.feature, making.flow);
    const now = marks.get("now");
    if (!own || !target || !now) return null;
    const frames = await load();
    const trail = trailOf(frames, now.id);
    const end = wayTo(own, target.name, endOf(target))?.scenes.at(-1)?.id;
    if (!trail || trail.base !== end || !trail.steps.length) return making;
    await files.save({ ...own, flows: own.flows.map((x) => (x === target ? extended(target, trail.steps) : x)) });
    await spend(trail.ids, making.feature, making.flow);
    return making;
  }
  let turn = 0;
  /** フローを流して、枠を撮り直す。指定が無ければ、まだ流していない物と、書き換わった物だけ */
  async function flow(asked?: string[]) {
    const mine = ++turn;
    const all = files.now.features.flatMap((feature) => feature.flows.flatMap(({ name }) => { const way = wayTo(feature, name); return way ? [{ id: `${feature.id}/${name}`, way, of: JSON.stringify(way) }] : []; }));
    await prune(new Set(all.flatMap(({ way }) => way.scenes.map(({ id }) => id))), new Set(all.map(({ id }) => id)));
    const kept = new Set((await states()).map(({ id }) => id));
    const stale = asked ? all.filter(({ id }) => asked.includes(id)) : all.filter(({ id, of, way }) => judged.get(id)?.of !== of || !judged.get(id)?.stopped && way.scenes.some((x) => x.own && !kept.has(x.id)));
    for (const { id, way, of } of stale) {
      if (mine !== turn || !overview) break;
      running = id;
      panel.draw();
      const verdict: Verdict = { id, of, made: Date.now(), ...await run(shadow, way, Boolean(asked), (scene, shot) => put({ ...shot, id: scene, link: null })) };
      await judge(verdict);
      if (overview) await draw();
    }
    if (mine !== turn) return;
    running = null;
    panel.draw();
  }

  const load = async (): Promise<Frame[]> => (await Promise.all((await states()).map(async (state) => { const kept = await get(state.id); return kept && { ...kept, ...state }; }))).filter((x) => x !== undefined);
  async function draw() {
    judged = new Map((await verdicts()).map((x) => [x.id, x]));
    overview?.draw(boardOf(files.now.features, await load(), [...judged.values()], marks.get("now")?.id ?? null, { w: innerWidth, h: innerHeight }));
    panel.draw();
  }
  async function look() {
    await recorder.flush();
    await files.ready;
    const made = await grow();
    const now = marks.get("now")?.id ?? null;
    overview?.root.remove();
    overview = new Overview({
      open: async (to) => {
        await overview?.into(to.id);
        if (to.id === marks.get("now")?.id) close(); else open(to);
      },
      name: async ({ id, frame: from }) => {
        fold(true);
        if (isFlow(id)) { const at = placeOf(id); if (at) panel.ask({ title: `「${at.flow}」から分ける`, from: { feature: at.feature, flow: at.flow, after: at.k } }); return; }
        const trail = trailOf(await load(), id);
        if (!trail || !from) return;
        const [swap, ...more] = trail.swaps;
        if (more.length || swap === null) { say("書き換えた返事は中身を残せないので、フローにできません"); return; }
        const at = trail.base ? placeOf(trail.base) : null;
        const { pathname, search, hash } = new URL(trail.root.opened);
        panel.ask({ title: "ここまでをフローにする", ...at ? { from: { feature: at.feature, flow: at.flow, after: at.k } } : { open: pathname + search + hash }, steps: trail.steps, swap, used: trail.ids });
      },
      remove: async ({ id, frame: gone }) => {
        if (!gone) return;
        await remove(gone);
        if (marks.get("now")?.id === id) marks.set("now", gone.link ? { id: gone.link.from, since: [] } : null);
        await draw();
        aimed();
      },
      edit: async (from, edit) => {
        const { target: { method, url }, make: how } = edit;
        const next: Frame = { ...from, id: crypto.randomUUID(), made: Date.now(), link: { from: from.id, kind: "reply", label: edit.label, swap: how && { method, path: new URL(url).pathname, make: how } }, exchanges: edited(from.exchanges, edit) };
        const shot = await redo(shadow, next);
        if (!shot) { say("その返事では画面が開きませんでした"); return; }
        await put({ ...next, ...shot, exchanges: next.exchanges, opened: next.opened, storages: next.storages, steps: next.steps });
        await draw();
        aimed();
      },
      todo: ({ id }) => { const at = placeOf(id); if (at) { fold(true); panel.choose(at.feature, at.flow); } },
      inset: () => opened() && innerWidth > 760 ? side.offsetWidth + 10 : 0,
    });
    shadow.insertBefore(overview.root, side);
    overview.root.focus({ preventScroll: true });
    render();
    await draw();
    if (now) overview.from(now);
    if (made) panel.choose(made.feature, made.flow); else overview.whole(!now);
    await flow();
  }
  function close() {
    turn++;
    running = null;
    overview?.root.remove();
    overview = null;
    pointing.lit = [];
    panel.chosen = null;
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
    const making = marks.get("making");
    const words = told || (pointing.mode ? pointing.mode.kind === "comment" ? "要素を押すか、ドラッグで囲んでください。⇧ で足せます" : "見えるはずの要素を、このフローの画面で押してください" : !overview && making ? `「${making.flow}」に足す操作をして、俯瞰に戻ってください` : "");
    note.hidden = !words;
    note.replaceChildren(words, ...pointing.mode ? [button("やめる", () => pointing.turn(null))] : []);
    const open = Boolean(overview) && opened();
    side.classList.toggle("open", open);
    side.hidden = !overview;
    tools.replaceChildren(
      tool("panel", "フローの一覧", () => fold(), { key: "⌥R", expanded: open }),
      ...open ? [el("span", { className: "gap" }), tool("run", "全部流す", () => runAll()), tool("more", "新しいフロー", () => panel.ask({ title: "新しく作る", open: location.pathname + location.search + location.hash }))] : []);
    modes.replaceChildren(
      overview ? tool("hand", "図を動かす", () => pointing.turn(null), { pressed: !pointing.mode }) : tool("cursor", "触る", () => pointing.turn(null), { pressed: !pointing.mode }),
      tool("comment", "コメント", comment, { key: "⌥C", pressed: pointing.mode?.kind === "comment" }),
      el("span", { className: "bar" }),
      tool("board", overview ? "触っていた画面に戻る" : "俯瞰", () => { if (overview) close(); else void look(); }, { key: "⌥V", expanded: Boolean(overview) }),
      ...restore ? [tool("again", "今のデータで開き直す", () => leave())] : []);
    if (open) { if (!panel.root.isConnected) side.append(panel.root); } else panel.root.remove();
  }
  const runAll = () => void flow(files.now.features.flatMap((feature) => feature.flows.map(({ name }) => `${feature.id}/${name}`)));

  async function start() {
    const stay = () => { front(host); requestAnimationFrame(stay); };
    stay();
    const cover = el("div", { className: "cover" });
    if (restore) shadow.append(cover);
    const to = await frame;
    if (to) show(cover, to);
    const skipped = await page.replay();
    if (to) {
      // 遅れて変わる所があるので、少し待つ
      for (let i = 0; i < 10 && !alike(to); i++) await sleep(50);
      const size = to.size.w === innerWidth && to.size.h === innerHeight;
      if (skipped) say(`押す所が見つからない操作が ${skipped} つありました`);
      else if (size && !alike(to)) say("残した時と違う所があります");
    } else await recorder.arrive();
    cover.remove();
    render();
  }
  void start();
}
