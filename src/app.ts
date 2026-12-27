// 本物の画面と俯瞰を行き来する所。
import "@ui-sdk/web/toast";
import { createToaster } from "@ui-sdk/web";
import { html, nothing, render as paint } from "lit";
import { boardOf } from "./board.ts";
import { Files } from "./design.ts";
import {
  el,
  find,
  front,
  hitIn,
  reopen,
  sleep,
  spotOf,
  TAG,
  within,
} from "./dom.ts";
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
import { inBar, scroll, tool } from "./ui.ts";
import css from "./style.css?inline";
import type { Comment, Frame, Mode, Verdict } from "./types.ts";

/** これより小さい違い（時刻の字など）は、同じ画面とみなす */
const SAME = 0.003;
const alike = ({ grid, size }: Frame) => differ(grid, gridOf(), size) < SAME;

export function begin() {
  const host = document.createElement(TAG);
  const shadow = host.attachShadow({ mode: "open" });
  /** 左右の欄と、下の真ん中の道具 */
  const shell = el("div");

  const mark = marks.get("restore");
  const restore = mark?.url === location.href ? mark : null;
  // 1回だけ戻す。読み込み直すと、今のデータの画面になる
  marks.set("restore", null);
  if (!restore) marks.set("now", null);
  const frame = restore ? get(restore.id) : Promise.resolve(undefined);

  // アプリより先に受け取り、debug mode への操作をアプリに渡さない
  window.addEventListener(
    "keydown",
    (e) => {
      const stop = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      const [first] = e.composedPath();
      const typing =
        first instanceof HTMLElement &&
        first.matches("input, textarea, select");
      if (e.key === "Escape") {
        const back = pointing.back();
        if (!back && !overview) return;
        stop();
        if (back) return;
        close();
        return;
      }
      const zoom =
        overview && !typing && !e.metaKey && !e.ctrlKey
          ? { "+": 1.25, "=": 1.25, "-": 0.8, "0": 0 }[e.key]
          : undefined;
      if (zoom !== undefined) {
        stop();
        if (zoom) overview?.zoom(zoom);
        else overview?.whole();
        return;
      }
      const asked = shortcut(e);
      if (!asked) return;
      stop();
      if (page.restoring) return;
      if (asked === "comment") pointing.turn(!pointing.on);
      else if (asked === "panel") fold();
      else if (overview) close();
      else void look();
    },
    true,
  );
  for (const type of [
    "pointerdown",
    "mousedown",
    "pointerup",
    "mouseup",
    "click",
    "keydown",
    "keyup",
    "input",
    "change",
  ])
    host.addEventListener(type, (e) => e.stopPropagation());
  // 左右の欄を押しても、書いている欄の焦点を外さない
  shell.addEventListener("mousedown", (e) => {
    if (e.target instanceof Element && !e.target.closest(".modes"))
      e.preventDefault();
  });

  const page = new Page(restore && { storages: restore.storages, frame });
  let overview: Overview | null = null;
  const toaster = createToaster({ duration: 2400 });
  let judged = new Map<string, Verdict>();
  let running: string | null = null;

  const mode = (): Mode => marks.get("mode") ?? "requirements";
  function turn(to: Mode) {
    marks.set("mode", to);
    pointing.close();
    void draw();
  }
  // ---- 左右の欄。アプリの上に浮かせる
  const wide = () => innerWidth > 760;
  const opened = () => marks.get("board") ?? (wide() && Boolean(overview));
  const widthOf = (selector: string) =>
    shell.querySelector<HTMLElement>(selector)?.offsetWidth ?? 0;
  const inset = () => ({
    left: wide() && opened() ? widthOf(".side.open") + 10 : 0,
    right:
      wide() && pointing.on && files.comments.length
        ? widthOf(".side.right") + 10
        : 0,
  });
  function fold() {
    marks.set("board", !opened());
    render();
  }

  /** 本物の画面で、要素を指す */
  const hit = (node: Element): Hit => ({
    ...spotOf(node, location.pathname),
    state: marks.get("now"),
    scale: 1,
    box: node.getBoundingClientRect(),
  });
  const live: Stage = {
    pick: (x, y) => {
      const node = hitIn(document, x, y);
      return node && hit(node);
    },
    sweep: (area) => within(document, area).map(hit),
    boxes: (spot, state) => {
      if (!spot.at.length)
        return state && state === marks.get("now")
          ? [new DOMRect(0, 0, innerWidth, innerHeight)]
          : [];
      const node = spot.page === location.pathname ? find(spot.at) : null;
      const box = node?.checkVisibility() ? node.getBoundingClientRect() : null;
      return box?.width ? [box] : [];
    },
  };
  const files = new Files((fresh) => {
    render();
    if (overview && fresh) void draw().then(() => flow());
  });
  const pointing = new Pointing({
    stage: () => overview ?? live,
    comments: () => files.comments,
    blank: () => Boolean(overview),
    screen: (id) => {
      const at = placeOf(files.features, id);
      if (at) return { screen: titlesTo(at), file: at.feature.id };
      // 俯瞰の余白なら、出しているフローへのコメント
      const flow = overview && !id ? current() : undefined;
      const feature = files.features.find(({ flows }) =>
        flows.some((x) => x.id === flow?.id),
      );
      return flow && feature
        ? { screen: [feature.title, ...flow.path], file: feature.id }
        : {};
    },
    send: (change) => files.comment(change),
    turned: () => {
      host.toggleAttribute("data-pointing", pointing.on);
      render();
    },
    wheel: (e) => {
      if (overview) overview.wheel(e);
      else scrollBy({ left: e.deltaX, top: e.deltaY, behavior: "instant" });
    },
  });
  const panel: Panel = new Panel({
    files,
    mode,
    turn,
    fold,
    verdict: (id) => judged.get(id),
    running: () => running,
    now: () => marks.get("now"),
    about: (label, node, state) => {
      if (pointing.on) pointing.about(label, node, state);
    },
    run: (ids) => void flow(ids),
    draw: render,
    look: () => void look(),
    show: async (id) => {
      if (!overview) {
        await look(id);
        return;
      }
      await draw();
      if (id) overview.one(id);
      else overview.whole();
    },
  });
  shadow.append(el("style", {}, css), shell, pointing.root);

  /** 俯瞰に出すフロー。選んでいなければ、いちばん上の物 */
  function current() {
    const all = flowsOf(shown(files.features, mode()));
    return all.find(({ id }) => id === panel.chosen) ?? all[0];
  }
  async function read(comment: Comment, row: DOMRect) {
    const [first] = comment.places;
    const at = overview && placeOf(files.features, first?.state ?? null);
    // 出しているフローに無い画面なら、その画面のフローに替える
    if (at && first?.state && !overview?.has(first.state)) {
      panel.choose(at.flow.id);
      await draw();
    }
    if (first && overview) overview.bring(first, first.state);
    else if (first)
      find(first.at)?.scrollIntoView({ block: "center", behavior: "instant" });
    pointing.read(comment, row);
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
  /** 流している画面が焦点を取るので、コメントを書く間と、アプリを触る間は待つ */
  const free = async () => {
    while (!overview || pointing.busy) await sleep(100);
  };
  /** 指定が無ければ、まだ流していない物と、書き換わった物だけ流す */
  async function flow(asked?: string[]) {
    if (files.wrong) return;
    const mine = ++round;
    const all = files.features.flatMap(({ of, flows }) =>
      flows.map((x) => ({ flow: x, of })),
    );
    await prune(
      new Set(
        all.flatMap(({ flow: x }) => x.screens.map((_, k) => sceneId(x, k))),
      ),
      new Set(all.map(({ flow: x }) => x.id)),
    );
    judged = new Map((await verdicts()).map((x) => [x.id, x]));
    const stale = asked
      ? all.filter(({ flow: x }) => asked.includes(x.id))
      : all.filter(({ flow: x, of }) => judged.get(x.id)?.of !== of);
    // 見ているフローから流す
    stale.sort(
      (a, b) =>
        Number(b.flow.id === panel.chosen) - Number(a.flow.id === panel.chosen),
    );
    for (const {
      flow: { id },
      flow: each,
      of,
    } of stale) {
      if (mine !== round) return;
      running = id;
      render();
      const verdict: Verdict = {
        id,
        of,
        made: Date.now(),
        wrong: await run(
          shadow,
          wayTo(each),
          Boolean(asked),
          free,
          (scene, shot) => put({ ...shot, id: scene }),
        ),
      };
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
      const feature = files.features.find(({ flows }) =>
        flows.some((x) => x.id === flow?.id),
      );
      if (flow)
        overview?.draw(
          boardOf(
            flow,
            shots,
            tests ? judged.get(flow.id) : undefined,
            marks.get("now"),
            { w: innerWidth, h: innerHeight },
            tests ? undefined : needsOf(files.docs[feature?.id ?? ""] ?? ""),
          ),
        );
    }
    render();
  }
  /** 俯瞰に移る。id があれば、その画面を大きく出す */
  async function look(id?: string) {
    await files.ready;
    if (overview) return;
    overview = new Overview({
      open: async (to) => {
        await overview?.into(to.id);
        if (to.id === marks.get("now")) close();
        else open(to);
      },
      bare: unbuilt,
      inset,
    });
    // 俯瞰で開いた左の欄は、画面に移っても出したままにする
    if (marks.get("board") === null && wide()) marks.set("board", true);
    shadow.insertBefore(overview.root, shell);
    shadow.append(overview.corner);
    overview.root.focus({ preventScroll: true });
    render();
    const first = current();
    if (first && first.id !== panel.chosen) panel.choose(first.id);
    await draw();
    const began = overview.start(marks.get("now"));
    if (id) overview.one(id);
    else overview.whole(!began);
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
  function say(text: string) {
    toaster.dismiss();
    toaster(text);
  }
  function render() {
    const board = opened();
    paint(
      html` <aside class="side float ${board ? "open" : ""}" aria-label="Flows">
          ${board ? panel.draw() : html`${tool("panel", "Flows", fold, { key: "⌥R", expanded: false, side: "right" })}${panel.title ? html`<ui-button @action=${fold}><button type="button" class="opened">${panel.title}</button></ui-button>` : nothing}`}
        </aside>
        ${
          pointing.on && files.comments.length
            ? html`<aside class="side right open float" aria-label="Comments">
                ${scroll(
                  "Comments",
                  html`<ol>
                    ${files.comments.map(
                      (note, i) =>
                        html` <li>
                          <ui-button
                            @action=${({ currentTarget }: Event) => {
                              const row =
                                currentTarget instanceof Element &&
                                currentTarget.firstElementChild;
                              if (row)
                                void read(note, row.getBoundingClientRect());
                            }}
                            ><button
                              type="button"
                              class="comment ${note.done ? "done" : ""}"
                            >
                              <i>${i + 1}</i
                              ><span
                                >${note.text}${note.replies?.length ? html`<small>${note.replies.at(-1)?.text}</small>` : nothing}</span
                              >
                            </button></ui-button
                          >
                        </li>`,
                    )}
                  </ol>`,
                )}
              </aside>`
            : nothing
        }
        <ui-toolbar class="modes float" aria-label="Tools">
          ${inBar(tool("comment", "Comment", () => pointing.turn(!pointing.on), { key: "⌥C", pressed: pointing.on, named: true }))}
          ${inBar(
            tool(
              overview ? "cursor" : "board",
              overview ? "Back to app" : "Overview",
              () => {
                if (overview) close();
                else void look();
              },
              { key: "⌥V", named: true },
            ),
          )}
        </ui-toolbar>
        <ui-toast-region .toaster=${toaster} side="top" align="center"
          ><template
            ><ui-toast class="note float"
              ><ui-toast-title></ui-toast-title></ui-toast></template
        ></ui-toast-region>`,
      shell,
    );
  }

  async function start() {
    const stay = () => {
      front(host);
      requestAnimationFrame(stay);
    };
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
      else if (same && !alike(to))
        say("This screen has changed since the last run");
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
