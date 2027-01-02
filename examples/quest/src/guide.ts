// ガイドの状態を進め、panel とタイマーの輪に映す。
import {
  createSystem,
  type Entity,
  type Mesh,
  type Object3D,
  type UIKit,
  type UIKitMLAsset,
  VisibilityState,
} from "@iwsdk/core";
import { Guide } from "./guide-component.ts";
import { clamp, clock, doneAt, INGREDIENTS, recipe, stepAt } from "./recipe.ts";
import { TICKS, tickOff, tickOn } from "./scene-assets/timer.scene-asset.ts";

const ACCENT = "#ffb454";
const DIM = "#4a4c52";
const BRIGHT = "#fafaf7";
const MUTED = "#6f7279";

export class GuideSystem extends createSystem({
  guide: { required: [Guide] },
}) {
  private eyebrow!: UIKit.Text;
  private title!: UIKit.Text;
  private body!: UIKit.Text;
  private back!: UIKit.Component;
  private nextLabel!: UIKit.Text;
  private dots: UIKit.Component[] = [];
  private rows: UIKit.Component[] = [];
  private names: UIKit.Text[] = [];
  private timer!: Object3D;
  private ticks!: Object3D[];
  private time!: UIKit.Text;
  private toggleLabel!: UIKit.Text;

  // 最後に映した状態。変わった時だけ映し直す
  private shownAt = Number.NaN;
  private shownSeconds = Number.NaN;
  private shownRunning = false;

  init(): void {
    const { world } = this;
    const card = world.requireSceneObject<UIKitMLAsset>("guide-card");
    const list = world.requireSceneObject<UIKitMLAsset>("ingredients-panel");
    const panel = world.requireSceneObject<UIKitMLAsset>("timer-panel");

    this.eyebrow = card.requireElementById("eyebrow");
    this.title = card.requireElementById("title");
    this.body = card.requireElementById("body");
    this.back = card.requireElementById("back");
    this.nextLabel = card.requireElementById("next-label");
    this.dots = recipe.steps.map((_, i) => card.requireElementById(`dot-${i}`));

    recipe.ingredients.forEach(({ name, amount }, i) => {
      this.rows.push(list.requireElementById(`row-${i}`));
      this.names.push(list.requireElementById(`name-${i}`));
      this.names[i].setProperties({ text: name });
      list
        .requireElementById<UIKit.Text>(`amount-${i}`)
        .setProperties({ text: amount });
    });

    this.timer = world.requireSceneObject("timer");
    this.ticks = world.requireSceneObject("timer-ring").children;
    this.time = panel.requireElementById("time");
    this.toggleLabel = panel.requireElementById("toggle-label");

    const on = (target: UIKit.Component, act: (guide: Entity) => void) => {
      const click = () => {
        const guide = this.queries.guide.entities.values().next().value;
        if (guide) act(guide);
      };
      target.addEventListener("click", click);
      this.cleanupFuncs.push(() => target.removeEventListener("click", click));
    };
    const at = (guide: Entity) => guide.getValue(Guide, "at") ?? INGREDIENTS;
    const go = (guide: Entity, to: number) =>
      guide.setValue(Guide, "at", clamp(recipe, to));
    on(this.back, (guide) => go(guide, at(guide) - 1));
    on(card.requireElementById("next"), (guide) =>
      go(guide, at(guide) === doneAt(recipe) ? INGREDIENTS : at(guide) + 1),
    );
    on(panel.requireElementById("toggle"), (guide) => this.toggle(guide));

    const enter = card.requireElementById("enter-xr");
    const launch = () => world.launchXR();
    enter.addEventListener("click", launch);
    this.cleanupFuncs.push(
      () => enter.removeEventListener("click", launch),
      world.visibilityState.subscribe((state) => {
        const flat = state === VisibilityState.NonImmersive;
        enter.setProperties({
          display: flat && world.xrEnabled ? "flex" : "none",
        });
      }),
    );
  }

  update(delta: number): void {
    const guide = this.queries.guide.entities.values().next().value;
    if (!guide) return;

    const at = clamp(recipe, guide.getValue(Guide, "at") ?? INGREDIENTS);
    if (at !== this.shownAt) {
      // 外から at だけを書かれても、その step のタイマーから始まる
      guide.setValue(Guide, "timerLeft", stepAt(recipe, at)?.timer ?? 0);
      guide.setValue(Guide, "timerRunning", false);
      this.shownAt = at;
      this.showStep(at);
    }

    let left = guide.getValue(Guide, "timerLeft") ?? 0;
    let running = guide.getValue(Guide, "timerRunning") ?? false;
    if (running) {
      left = Math.max(0, left - delta);
      running = left > 0;
      guide.setValue(Guide, "timerLeft", left);
      guide.setValue(Guide, "timerRunning", running);
    }
    const seconds = Math.ceil(left);
    if (seconds !== this.shownSeconds || running !== this.shownRunning) {
      this.shownSeconds = seconds;
      this.shownRunning = running;
      this.showTimer(at, left, running);
    }
  }

  private toggle(guide: Entity): void {
    const full = stepAt(
      recipe,
      guide.getValue(Guide, "at") ?? INGREDIENTS,
    )?.timer;
    if (!full) return;
    if ((guide.getValue(Guide, "timerLeft") ?? 0) <= 0) {
      guide.setValue(Guide, "timerLeft", full);
      return;
    }
    guide.setValue(
      Guide,
      "timerRunning",
      !guide.getValue(Guide, "timerRunning"),
    );
  }

  private showStep(at: number): void {
    const step = stepAt(recipe, at);
    const count = recipe.steps.length;
    if (step) {
      this.eyebrow.setProperties({ text: `STEP ${at + 1} OF ${count}` });
      this.title.setProperties({ text: step.title });
      this.body.setProperties({ text: step.body });
      this.nextLabel.setProperties({
        text: at === count - 1 ? "Finish" : "Next",
      });
    } else if (at === INGREDIENTS) {
      this.eyebrow.setProperties({ text: "BEFORE YOU START" });
      this.title.setProperties({ text: recipe.title });
      this.body.setProperties({ text: recipe.about });
      this.nextLabel.setProperties({ text: "Start cooking" });
    } else {
      this.eyebrow.setProperties({ text: "DONE" });
      this.title.setProperties({ text: "Enjoy your meal" });
      this.body.setProperties({ text: `Your ${recipe.title} is ready.` });
      this.nextLabel.setProperties({ text: "Start over" });
    }
    this.back.setProperties({ opacity: at === INGREDIENTS ? 0 : 1 });
    this.dots.forEach((dot, i) =>
      dot.setProperties({
        backgroundColor: i === at ? ACCENT : i < at ? BRIGHT : DIM,
      }),
    );
    this.rows.forEach((row, i) => {
      const used = step?.uses.includes(i) ?? false;
      row.setProperties({ backgroundColor: used ? "#3a3326" : "#00000000" });
      this.names[i].setProperties({
        color: used ? ACCENT : step ? MUTED : BRIGHT,
      });
    });
    this.timer.visible = step?.timer !== undefined;
  }

  private showTimer(at: number, left: number, running: boolean): void {
    const full = stepAt(recipe, at)?.timer;
    if (!full) return;
    this.time.setProperties({ text: clock(left) });
    this.toggleLabel.setProperties({
      text: running
        ? "Pause"
        : left <= 0
          ? "Reset"
          : left < full
            ? "Resume"
            : "Start",
    });
    const lit = Math.ceil((left / full) * TICKS);
    this.ticks.forEach((tick, i) => {
      (tick as Mesh).material = i < lit ? tickOn : tickOff;
    });
  }
}
