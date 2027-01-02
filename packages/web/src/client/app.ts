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
import {
  flowsOf,
  type Paper,
  paperOf,
  placeOf,
  sceneId,
  shown,
  specOf,
  titlesTo,
  wayTo,
} from "./flows.ts";
import { locatorOf } from "./locate.ts";
import { namesOf, refOf } from "../../../cli/src/ref.ts";
import { Overview } from "./overview.ts";
import { Page, shortcut } from "./page.ts";
import { Panel } from "./panel.ts";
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
import { tools } from "./tools.tsx";
import { scroll, tool } from "./ui.ts";
import css from "./style.css?inline";
import parts from "@scryflow/ui/shadow.css?inline";
import type { Comment, Feature, Flow, Frame, Mode, Verdict } from "./types.ts";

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
      if (reading) shut();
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
  /** 読んでいる紙が、papersIn のどれか */
  let from = "";
  let wanted: string | null = null;
  async function peruse(path: string) {
    wanted = path;
    const text = await files.read(path);
    // 読んでいる間に、別のファイルを選ぶか閉じた
    if (wanted !== path) return;
    if (text === null) {
      shut();
      return;
    }
    reading = { name: path, path, text };
    render();
  }
  function shut() {
    wanted = reading = null;
    overview?.fold();
    render();
  }
  function file(on: boolean) {
    if (on && pointing.on) pointing.turn(false);
    filing = on;
    if (on) render();
    else shut();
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
    locator: locatorOf(node),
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
    if (fresh && reading?.path) void peruse(reading.path);
    else if (fresh && reading) {
      const feature = chosen();
      reading = (feature && papersIn(feature).get(from)) ?? null;
      if (!reading) shut();
    }
    if (overview && fresh) void draw().then(() => flow());
  });
  const pointing = new Pointing({
    stage: () => overview ?? live,
    comments: () => files.comments,
    blank: () => Boolean(overview),
    where: (place) => {
      const at = placeOf(files.features, place?.state ?? null);
      if (at) return { ref: refOf(titlesTo(at)), file: at.flow.file };
      // 要件の文か、俯瞰の余白なら、その文を書いたフローか、出している機能へのコメント
      const feature =
        !place?.state && (overview || place?.page === "")
          ? chosen()
          : undefined;
      const label = place?.label;
      const picked = feature?.flows.find(({ id }) => id === panel.flow);
      // 同じ名前のフローが別の枝にもあるので、選んだ物を先に見る
      const flow =
        !label || picked?.name === label
          ? picked
          : feature?.flows.find(
              ({ name, notes }) =>
                name === label ||
                notes.some(({ text }) => text.includes(label)),
            );
      const file = (flow ?? feature?.flows[0])?.file;
      return feature && file
        ? { ref: refOf([feature.title, ...(flow?.path ?? [])]), file }
        : {};
    },
    attach: (file) => files.attach(file),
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
  /** 広げて読める物の全部を、書いてある所で引けるようにする */
  const papersIn = (feature: Feature) =>
    new Map<string, Paper | undefined>([
      ["", specOf(feature)],
      ...feature.flows.flatMap(({ id, name, notes, screens }) =>
        [{ title: name, notes }, ...screens].flatMap((x, k) =>
          x.notes.map((note, n): [string, Paper] => [
            [id, k, n].join("#"),
            paperOf(note, x.title),
          ]),
        ),
      ),
    ]);
  const panel: Panel = new Panel({
    files,
    mode,
    turn,
    fold,
    verdict: (id) => judged.get(id),
    running: () => running,
    now: () => marks.get("now"),
    spec: () => {
      const flow = panel.feature ? current() : undefined;
      const feature = chosen();
      if (overview || mode() === "tests" || !flow || !feature)
        return { notes: [] };
      const now = marks.get("now") ?? "";
      const { title = "", notes = [] } =
        wayTo(flow).find(({ id }) => id === now)?.screen ?? {};
      return {
        notes: [
          ...notes.map((note) => ({
            note,
            at: title,
            screen: now,
          })),
          ...flow.notes.map((note) => ({ note, at: flow.name })),
        ],
        page: specOf(feature),
      };
    },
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
      // 一覧から選んだら、広げていた紙は閉じる
      wanted = reading = null;
      await draw();
      if (id) overview.one(id);
      else overview.whole();
    },
  });
  // 部品の CSS（Tailwind の layer）の上に、今までの CSS を1つの layer として重ねる。utilities はその上に来る
  shadow.append(
    el(
      "style",
      {},
      `@layer properties, ui-sdk, theme, base, legacy, components, utilities;\n${parts}\n@layer legacy {\n${css}\n}`,
    ),
    shell,
    pointing.root,
  );
  /** 下の真ん中の道具。ガラスの面は React の部品（@scryflow/ui）で描く */
  const bar = el("div", { className: "modes" });
  const drawTools = tools(bar, shadow);

  /** 俯瞰に出す機能。選んでいなければ、開いている画面の物か、いちばん上の物 */
  function chosen() {
    const all = shown(files.features, mode());
    const id =
      panel.feature ?? placeOf(files.features, marks.get("now"))?.feature.id;
    return all.find((x) => x.id === id) ?? all[0];
  }
  /** 開いている画面のフロー。選んだフローがその画面を通るなら、そちらにする */
  function current() {
    const flows = chosen()?.flows ?? [];
    const through = flows.filter((x) =>
      wayTo(x).some(({ id }) => id === marks.get("now")),
    );
    return (
      through.find(({ id }) => id === panel.flow) ?? through[0] ?? flows[0]
    );
  }
  async function read(comment: Comment, row: DOMRect) {
    const [first] = comment.elements;
    const at = overview && placeOf(files.features, first?.state ?? null);
    // 出している機能に無い画面なら、その画面の機能に替える
    if (at && first?.state && !overview?.has(first.state)) {
      panel.choose(at.flow.id);
      await draw();
    }
    // 要件の文なら、その要件を出す
    const near = files.features.filter(
      ({ file, flows }) =>
        file === comment.file || flows.some((x) => x.file === comment.file),
    );
    const about =
      near.find(
        ({ title }) => title === (comment.ref && namesOf(comment.ref)[0]),
      ) ?? near[0];
    if (first && !first.at.length && !first.state && about)
      if (chosen()?.id !== about.id) {
        panel.choose(about.id);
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
    // 見ている機能から流す
    const seen = ({ id }: Flow) => featureOf(id)?.id === panel.feature;
    stale.sort((a, b) => Number(seen(b)) - Number(seen(a)));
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
      const [feature, tests] = [chosen(), mode() === "tests"];
      if (feature)
        overview?.draw(
          boardOf(
            feature,
            shots,
            tests ? judged : new Map(),
            marks.get("now"),
            sized(),
            !tests,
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
      read: (page) => {
        if (page.path) {
          void peruse(page.path);
          return;
        }
        const feature = chosen();
        const same = [...(feature ? papersIn(feature) : [])].find(
          ([, x]) =>
            x?.name === page.name &&
            x.title === page.title &&
            x.text === page.text,
        );
        from = same?.[0] ?? "";
        reading = page;
        render();
      },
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
    const first = chosen();
    if (first && first.id !== panel.feature) panel.choose(first.id);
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
    wanted = reading = null;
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
    drawTools({
      theme: marks.get("theme"),
      commenting: pointing.on,
      overview: Boolean(overview),
      comment: () => pointing.turn(!pointing.on),
      look: () => {
        if (overview) close();
        else void look();
      },
    });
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
                              class="comment ${note.resolved ? "done" : ""}"
                            >
                              <i>${i + 1}</i
                              ><span
                                >${note.body}${note.replies.length ? html`<small>${note.replies.at(-1)?.body}</small>` : nothing}</span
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
        ${reading ? sheet(reading, shut) : nothing}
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
        ${bar}
        <ui-toast-region .toaster=${toaster} side="top" align="center"
          ><template
            ><ui-toast class="toast float"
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
