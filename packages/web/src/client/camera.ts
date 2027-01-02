// 図を動かす・拡大する。proto（wwwyo/skills）の camera を、この図に要る分だけ移した物。
export interface Pose {
  x: number;
  y: number;
  z: number;
}
interface Point {
  x: number;
  y: number;
}

const SLOP = 4;
const calm = matchMedia("(prefers-reduced-motion: reduce)");

export class Camera {
  pose: Pose = { x: 0, y: 0, z: 1 };
  /** 直前に押したのが、図を動かすためだったか */
  dragged = false;
  size = { w: 0, h: 0 };
  #speed: Pose = { x: 0, y: 0, z: 0 };
  #running = 0;
  #fingers = new Map<number, Point>();
  #trail: (Point & { t: number })[] = [];
  #pinch?: { gap: number; z: number };
  readonly #view: HTMLElement;
  readonly #moved: () => void;

  constructor(view: HTMLElement, moved: () => void) {
    this.#view = view;
    this.#moved = moved;
    this.#listen();
  }

  set(pose: Partial<Pose>) {
    this.stop();
    this.#place({ ...this.pose, ...pose });
  }
  /** ばねで近づく。途中で呼んでも、今の位置と速さから続ける */
  glide(to: Partial<Pose>) {
    const goal = { ...this.pose, ...to };
    if (calm.matches) {
      this.set(goal);
      return Promise.resolve();
    }
    cancelAnimationFrame(this.#running);
    const omega = (2 * Math.PI) / 0.34;
    let last = performance.now();
    return new Promise<void>((done) => {
      const tick = (now: number) => {
        const dt = Math.min(0.032, Math.max(0, now - last) / 1000);
        last = now;
        const next = { ...this.pose };
        let rest = true;
        for (const k of ["x", "y", "z"] as const) {
          const off = this.pose[k] - goal[k];
          const pull = (this.#speed[k] + omega * off) * dt;
          const fade = Math.exp(-omega * dt);
          next[k] = goal[k] + (off + pull) * fade;
          this.#speed[k] = (this.#speed[k] - omega * pull) * fade;
          if (Math.abs(next[k] - goal[k]) > (k === "z" ? 0.0005 : 0.4))
            rest = false;
        }
        this.#place(rest ? goal : next);
        if (!rest) {
          this.#running = requestAnimationFrame(tick);
          return;
        }
        this.stop();
        done();
      };
      this.#running = requestAnimationFrame(tick);
    });
  }
  stop() {
    cancelAnimationFrame(this.#running);
    this.#speed = { x: 0, y: 0, z: 0 };
  }
  zoomed(by: number, at: Point): Pose {
    const z = Math.min(2, Math.max(0.03, this.pose.z * by));
    const k = z / this.pose.z;
    return {
      x: at.x - (at.x - this.pose.x) * k,
      y: at.y - (at.y - this.pose.y) * k,
      z,
    };
  }
  zoom(by: number) {
    void this.glide(
      this.zoomed(by, {
        x: this.#view.clientWidth / 2,
        y: this.#view.clientHeight / 2,
      }),
    );
  }

  /** 図を見失わないように、端が少しは残る所で止める */
  #place({ x, y, z }: Pose) {
    const keep = 80;
    this.pose = {
      x: Math.min(
        this.#view.clientWidth - keep,
        Math.max(keep - this.size.w * z, x),
      ),
      y: Math.min(
        this.#view.clientHeight - keep,
        Math.max(keep - this.size.h * z, y),
      ),
      z,
    };
    this.#moved();
  }
  #listen() {
    const view = this.#view;
    const inside = (e: Event) =>
      !(
        e.composedPath()[0] instanceof Element &&
        (e.composedPath()[0] as Element).closest("dialog")
      );
    view.addEventListener(
      "wheel",
      (e) => {
        if (!inside(e)) return;
        e.preventDefault();
        const unit = e.deltaMode === 1 ? 16 : 1;
        if (e.ctrlKey || e.metaKey)
          this.set(
            this.zoomed(
              Math.exp(-Math.max(-30, Math.min(30, e.deltaY * unit)) / 100),
              { x: e.clientX, y: e.clientY },
            ),
          );
        else
          this.set({
            x:
              this.pose.x -
              (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * unit,
            y: this.pose.y - (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * unit,
          });
      },
      { passive: false },
    );
    view.addEventListener("pointerdown", (e) => {
      if (e.button > 1 || !inside(e)) return;
      if (!this.#fingers.size) this.dragged = false;
      this.stop();
      this.#fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.#trail = [];
      this.#pinch = undefined;
    });
    view.addEventListener("pointermove", (e) => {
      const before = this.#fingers.get(e.pointerId);
      if (!before) return;
      const now = { x: e.clientX, y: e.clientY };
      if (!this.dragged) {
        if (
          this.#fingers.size === 1 &&
          Math.hypot(now.x - before.x, now.y - before.y) < SLOP
        )
          return;
        this.dragged = true;
        view.setPointerCapture(e.pointerId);
      }
      this.#fingers.set(e.pointerId, now);
      const [a, b] = [...this.#fingers.values()];
      if (a && b) {
        const gap = Math.hypot(a.x - b.x, a.y - b.y);
        this.#pinch ??= { gap, z: this.pose.z };
        const next = this.zoomed(
          (this.#pinch.z * gap) / this.#pinch.gap / this.pose.z,
          { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        );
        this.#place({
          ...next,
          x: next.x + (now.x - before.x) / 2,
          y: next.y + (now.y - before.y) / 2,
        });
        return;
      }
      this.#trail = [
        ...this.#trail.filter((p) => e.timeStamp - p.t < 80),
        { ...now, t: e.timeStamp },
      ];
      this.#place({
        ...this.pose,
        x: this.pose.x + now.x - before.x,
        y: this.pose.y + now.y - before.y,
      });
    });
    for (const kind of ["pointerup", "pointercancel"] as const)
      view.addEventListener(kind, (e) => {
        if (!this.#fingers.delete(e.pointerId) || this.#fingers.size) return;
        const [first, last] = [this.#trail[0], this.#trail.at(-1)];
        if (
          !this.dragged ||
          !first ||
          !last ||
          last.t === first.t ||
          e.timeStamp - last.t > 60
        )
          return;
        const [dx, dy] = [
          ((last.x - first.x) / (last.t - first.t)) * 120,
          ((last.y - first.y) / (last.t - first.t)) * 120,
        ];
        if (Math.hypot(dx, dy) > 12)
          void this.glide({ x: this.pose.x + dx, y: this.pose.y + dy });
      });
  }
}
