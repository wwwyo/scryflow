// 本物の画面と俯瞰を行き来する所。
import "@ui-sdk/web/toast";
import { createToaster } from "@ui-sdk/web";
import { html, nothing, render as paint } from "lit";
import { boardOf } from "./board.ts";
import { Files } from "./design.ts";
import { alike, type Device, type Task } from "./device.ts";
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
import { flowsOf, placeOf, sceneId, specOf, titlesTo, wayTo } from "./flows.ts";
import { Overview } from "./overview.ts";
import { Page, shortcut } from "./page.ts";
import { Panel, shown } from "./panel.ts";
import { Pointing, type Hit, type Stage } from "./pointing.ts";
import { run } from "./run.ts";
import { settings, SIZES } from "./settings.ts";
import { scrolled, show } from "./snapshot.ts";
import {
  frames,
  get,
  judge,
  marks,
  prune,
  put,
  verdicts,
  width,
} from "./store.ts";
import { wear } from "./theme.ts";
import { sheet, tree, type Sheet } from "./tree.ts";
import { inBar, scroll, tool } from "./ui.ts";
import css from "./style.css?inline";
import type { Comment, Frame, Mode, Verdict } from "./types.ts";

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

  // アプリより先に受け取り、scryflow への操作をアプリに渡さない
  const keyed = (e: KeyboardEvent) => {
    const stop = () => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const [first] = e.composedPath();
    const typing =
      first instanceof HTMLElement && first.matches("input, textarea, select");
    if (e.key === "Escape") {
      if (setting) return;
      const back = pointing.back();
      if (!back && !reading && !overview) return;
      stop();
      if (back) return;
      if (reading) void peruse(null);
      else close();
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
    if (page.restoring || device?.busy) return;
    if (asked === "comment") pointing.turn(!pointing.on);
    else if (asked === "panel") fold();
    else if (overview) close();
    else void look();
  };
  window.addEventListener("keydown", keyed, true);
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
    left: wide() && opened() ? widthOf(".side.open") + 12 : 0,
    right:
      wide() && (filing || (pointing.on && files.comments.length))
        ? widthOf(".side.right") + 12
        : 0,
  });
  // UI SDK の resizable は、shadow root の中では動かない
  const NARROW = 264;
  const most = () => Math.max(NARROW, Math.min(640, innerWidth * 0.6));
  const sideWidth = () => Math.min(most(), Math.max(NARROW, width.get()));
  function widen(to: number) {
    width.set(Math.round(Math.min(most(), Math.max(NARROW, to))));
    render();
  }
  const edge = () =>
    html`<div
      class="edge"
      role="separator"
      tabindex="0"
      aria-label="Panel width"
      aria-orientation="vertical"
      aria-valuemin=${NARROW}
      aria-valuemax=${Math.round(most())}
      aria-valuenow=${Math.round(sideWidth())}
      @pointerdown=${(e: PointerEvent) => {
        if (e.button || !(e.currentTarget instanceof Element)) return;
        const { currentTarget: handle, clientX, pointerId } = e;
        const from = sideWidth();
        handle.setPointerCapture(pointerId);
        const drag = new AbortController();
        const { signal } = drag;
        handle.addEventListener(
          "pointermove",
          (to) => {
            if (to instanceof PointerEvent) widen(from + to.clientX - clientX);
          },
          { signal },
        );
        handle.addEventListener("lostpointercapture", () => drag.abort(), {
          signal,
        });
      }}
      @dblclick=${() => widen(304)}
      @keydown=${(e: KeyboardEvent) => {
        const by = { ArrowLeft: -16, ArrowRight: 16 }[e.key];
        if (by) widen(sideWidth() + by);
      }}
    ></div>`;
  // ---- ファイルの一覧。コメントの一覧と同じ所に出す
  let filing = false;
  let reading: Sheet | null = null;
  let wanted: string | null = null;
  async function peruse(path: string | null) {
    wanted = path;
    const text = path && (await files.read(path));
    // 読んでいる間に、別のファイルを選ぶか閉じた
    if (wanted !== path) return;
    reading = path && typeof text === "string" ? { path, text } : null;
    render();
  }
  function file(on: boolean) {
    if (on && pointing.on) pointing.turn(false);
    filing = on;
    if (!on) wanted = reading = null;
    render();
  }

  function fold() {
    marks.set("board", !opened());
    render();
  }

  // ---- 本物の画面。大きさを決めたら、窓の代わりに iframe で動かす
  let device: {
    root: HTMLElement;
    seat: Device;
    task: Task;
    /** 開き終えるまで true */ busy: boolean;
  } | null = null;
  const sized = () => {
    const name = marks.get("size");
    return name && SIZES[name];
  };
  /** 本物の画面を出す所。大きければ、道具に重ならないよう縮める */
  const place = () => {
    const size = sized();
    if (!size) return new DOMRect(0, 0, innerWidth, innerHeight);
    const [w, h] = [innerWidth - 20, innerHeight - 76];
    const z = Math.min(1, w / size.w, h / size.h);
    return new DOMRect(
      (innerWidth - size.w * z) / 2,
      10 + (h - size.h * z) / 2,
      size.w * z,
      size.h * z,
    );
  };
  const inside = () => {
    const { x, y, width } = place();
    const page = device?.seat.contentWindow ?? window;
    return {
      page,
      doc: page.document,
      at: page.location.pathname,
      z: width / (sized()?.w ?? innerWidth),
      x,
      y,
    };
  };
  function fit() {
    const size = sized();
    if (!device || !size) return;
    const { x, y, z } = inside();
    Object.assign(device.root.style, {
      width: `${size.w}px`,
      height: `${size.h}px`,
      transform: `translate(${x}px, ${y}px) scale(${z})`,
    });
  }
  addEventListener("resize", fit);
  /** 決めた大きさの iframe で開く。to があれば、その画面に戻す */
  function enter(url: string, to?: Frame) {
    device?.root.parentElement?.remove();
    const seat: Device = el("iframe", { title: "App" });
    const cover = el("div", { className: "cover" });
    const root = el("div", { className: "device" }, seat, cover);
    const task: Task = {
      restore: to,
      keyed,
      opened: (skipped, same) => {
        cover.remove();
        if (mine.busy) told(skipped, same);
        mine.busy = false;
        const { href } = inside().page.location;
        if (device === mine) history.replaceState(null, "", href);
      },
    };
    const mine = { root, seat, task, busy: true };
    device = mine;
    seat.scryflowTask = task;
    seat.src = url;
    shadow.insertBefore(
      el("div", { className: "ground" }, root),
      overview?.root ?? shell,
    );
    fit();
    if (to) show(cover, { ...to, size: sized() ?? to.size });
  }
  /** 開いているのがフローの画面なら、それ。大きさを替えても、その画面のままにする */
  async function touched() {
    const now = await get(marks.get("now") ?? "");
    return now?.page === inside().at ? now : undefined;
  }
  /** iframe をやめて、窓の大きさで開き直す */
  async function leave() {
    if (setting) marks.set("setting", true);
    const to = await touched();
    if (to) open(to);
    else {
      history.replaceState(null, "", inside().page.location.href);
      reopen();
    }
  }
  async function change(look: Parameters<Parameters<typeof settings>[1]>[0]) {
    if (look.theme !== undefined) {
      marks.set("theme", look.theme);
      wear(look.theme);
      device?.task.wear?.(look.theme);
    }
    if (look.size !== undefined) {
      marks.set("size", look.size);
      if (look.size) {
        const { href } = inside().page.location;
        const to = await touched();
        enter(to?.opened ?? href, to);
      } else if (!overview) await leave();
    }
    await draw();
    if (overview) {
      if (look.size !== undefined) overview.whole();
      await flow();
    }
  }

  /** 本物の画面で、要素を指す */
  const onScreen = (box: DOMRect) => {
    const { x, y, z } = inside();
    return new DOMRect(
      box.x * z + x,
      box.y * z + y,
      box.width * z,
      box.height * z,
    );
  };
  const hit = (node: Element): Hit => ({
    ...spotOf(node, inside().at),
    state: marks.get("now"),
    scale: inside().z,
    box: onScreen(node.getBoundingClientRect()),
  });
  const live: Stage = {
    pick: (x, y) => {
      const to = inside();
      const node = hitIn(to.doc, (x - to.x) / to.z, (y - to.y) / to.z);
      return node && hit(node);
    },
    sweep: (area) => {
      const { doc, x, y, z } = inside();
      return within(
        doc,
        new DOMRect(
          (area.x - x) / z,
          (area.y - y) / z,
          area.width / z,
          area.height / z,
        ),
      ).map(hit);
    },
    boxes: (spot, state) => {
      if (!spot.at.length)
        return state && state === marks.get("now") ? [place()] : [];
      const { doc, at } = inside();
      const node = spot.page === at ? find(spot.at, doc) : null;
      const box =
        node?.checkVisibility() && onScreen(node.getBoundingClientRect());
      const { top, bottom } = place();
      return box && box.width && box.bottom > top && box.top < bottom
        ? [box]
        : [];
    },
  };
  const files = new Files((fresh) => {
    render();
    if (fresh && reading) void peruse(reading.path);
    if (overview && fresh) void draw().then(() => flow());
  });
  const pointing = new Pointing({
    stage: () => overview ?? live,
    comments: () => files.comments,
    blank: () => Boolean(overview),
    screen: (place) => {
      const at = placeOf(files.features, place?.state ?? null);
      if (at) return { screen: titlesTo(at), file: at.flow.file };
      // 要件の文か、俯瞰の余白なら、出しているフローへのコメント
      const flow =
        !place?.state && (overview || place?.page === "")
          ? current()
          : undefined;
      const feature = files.features.find(({ flows }) =>
        flows.some((x) => x.id === flow?.id),
      );
      return flow && feature
        ? { screen: [feature.title, ...flow.path], file: flow.file }
        : {};
    },
    send: (change) => files.comment(change),
    turned: () => {
      host.toggleAttribute("data-pointing", pointing.on);
      if (pointing.on) file(false);
      else render();
    },
    wheel: (e) => {
      if (overview) overview.wheel(e);
      else
        inside().page.scrollBy({
          left: e.deltaX,
          top: e.deltaY,
          behavior: "instant",
        });
    },
  });
  const featureOf = (flow?: string) =>
    files.features.find(({ flows }) => flows.some(({ id }) => id === flow));
  const paperOf = (flow?: string) => {
    const feature = featureOf(flow);
    return feature && specOf(feature);
  };
  /** 紙の文を指したら、同じ文を spec に書いた要素を塗る */
  let asked: string | null = null;
  async function light(text: string | null) {
    asked = text;
    const flow = current();
    const now = marks.get("now");
    const scenes = (text && flow ? wayTo(flow) : []).filter(
      ({ id, screen }) =>
        (overview || id === now) &&
        screen.needs.some((need) => need.text === text),
    );
    const seen = await Promise.all(
      scenes.map(async ({ id, screen }) => ({ frame: await get(id), screen })),
    );
    if (text !== asked) return;
    pointing.lit = seen.flatMap(({ frame, screen }) =>
      screen.needs.flatMap((need, i) => {
        const at = frame?.needs[i];
        return at && need.text === text
          ? [{ page: frame.page, at, label: "", state: frame.id }]
          : [];
      }),
    );
  }
  const panel: Panel = new Panel({
    files,
    mode,
    turn,
    fold,
    verdict: (id) => judged.get(id),
    running: () => running,
    now: () => marks.get("now"),
    spec: () =>
      overview || mode() === "tests"
        ? undefined
        : paperOf(panel.chosen ?? undefined),
    light,
    about: (label, node, state) => {
      if (pointing.on) pointing.about(label, node, state);
    },
    run: (ids) => void flow(ids),
    draw: render,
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
    // 要件の文なら、その要件を出す
    const about = files.features.find(
      ({ id, flows }) =>
        id === comment.file || flows.some(({ file }) => file === comment.file),
    );
    if (first && !first.at.length && !first.state && about)
      if (featureOf(current()?.id) !== about && about.flows[0]) {
        panel.choose(about.flows[0].id);
        await draw();
        overview?.whole();
      }
    if (first && overview) overview.bring(first, first.state);
    else if (first)
      find(first.at, inside().doc)?.scrollIntoView({
        block: "center",
        behavior: "instant",
      });
    pointing.read(comment, row);
  }

  /** その画面の本物を開く。保存領域は仮の物なので、本人の物は変わらない */
  function open(to: Frame) {
    if (sized()) {
      marks.set("now", to.id);
      enter(to.opened, to);
      close();
      return;
    }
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
    const all = flowsOf(files.features);
    await prune(
      new Set(all.flatMap((x) => x.screens.map((_, k) => sceneId(x, k)))),
      new Set(all.map((x) => x.id)),
    );
    judged = new Map((await verdicts()).map((x) => [x.id, x]));
    const size = sized() ?? { w: innerWidth, h: innerHeight };
    // 大きさや theme を替えたら、流し直す
    const look = [marks.get("size"), marks.get("theme")].join();
    const stale = asked
      ? all.filter((x) => asked.includes(x.id))
      : all.filter((x) => judged.get(x.id)?.of !== x.of + look);
    // 見ているフローから流す
    stale.sort(
      (a, b) => Number(b.id === panel.chosen) - Number(a.id === panel.chosen),
    );
    for (const each of stale) {
      const { id, of } = each;
      if (mine !== round) return;
      running = id;
      render();
      const verdict: Verdict = {
        id,
        of: of + look,
        made: Date.now(),
        wrong: await run(
          shadow,
          wayTo(each),
          size,
          Boolean(asked),
          free,
          async (scene, shot) => {
            if (mine === round) await put({ ...shot, id: scene });
          },
        ),
      };
      // 流している間に大きさや中身が替わったら、次の回の結果を使う
      if (mine !== round) return;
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
      if (flow)
        overview?.draw(
          boardOf(
            flow,
            shots,
            tests ? judged.get(flow.id) : undefined,
            marks.get("now"),
            sized(),
            tests ? undefined : paperOf(flow.id),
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
      live: () => ({
        page: inside().at,
        scroll: device ? (device.task.scrolled?.() ?? []) : scrolled(),
      }),
      place,
      light,
      mark: (spots) => {
        pointing.lit = spots;
      },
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
    if (device && !sized()) {
      void leave();
      return;
    }
    overview?.root.remove();
    overview?.corner.remove();
    overview = null;
    pointing.close();
    render();
  }

  const reset = marks.get("setting") ?? false;
  marks.set("setting", null);
  let setting = reset;
  function told(skipped: number, same: boolean) {
    if (skipped) say(`${skipped} step(s) couldn’t be replayed`);
    else if (!same) say("This screen has changed since the last run");
  }
  const unbuilt = () => say("This screen isn’t built yet");
  function say(text: string) {
    toaster.dismiss();
    toaster(text);
  }
  function render() {
    // 暗いアプリの上に明るい道具を置くと、ガラスが濁る
    host.style.colorScheme = marks.get("theme") ?? "";
    const board = opened();
    host.toggleAttribute("data-reading", Boolean(reading));
    host.style.setProperty("--wide", `${sideWidth()}px`);
    paint(
      html` <aside
          class="side float ${board ? "open" : ""}"
          aria-label="Flows"
          style=${board ? `--side: ${sideWidth()}px` : ""}
        >
          ${board ? html`${panel.draw()}${edge()}` : html`${tool("panel", "Flows", fold, { key: "⌥R", expanded: false, side: "right" })}${panel.title ? html`<ui-button @action=${fold}><button type="button" class="opened">${panel.title}</button></ui-button>` : nothing}`}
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
        ${
          filing
            ? html`<aside class="side right open float" aria-label="Files">
                <h2>Files</h2>
                ${scroll(
                  "Files",
                  files.paths.length
                    ? tree(files.paths, reading?.path, (path) => {
                        // 並べると中身が細くなる幅では、一覧を閉じて見せる
                        if (innerWidth <= 1100) filing = false;
                        void peruse(path);
                      })
                    : html`<p class="quiet">No files yet</p>`,
                )}
              </aside>`
            : nothing
        }
        ${reading ? sheet(reading, () => void peruse(null)) : nothing}
        <div class="corner top float">
          ${tool("folder", "Files", () => file(!filing), { pressed: filing, side: "bottom" })}${settings(
            { size: marks.get("size"), theme: marks.get("theme") },
            (look) => void change(look),
            (e) => {
              // 流している画面が焦点を取っても、開いたままにする
              if (
                e.detail.reason === "focus-out" &&
                shadow.activeElement?.matches(".seat")
              )
                e.preventDefault();
              else setting = e.detail.value;
            },
            reset,
          )}
        </div>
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
    if (sized()) enter(location.href);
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
      told(skipped, !same || alike(to));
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
