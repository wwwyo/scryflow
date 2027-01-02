// タイマーの輪。残り時間のぶんだけ目盛りが光る。
import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from "@iwsdk/core";

export const TICKS = 60;
export const tickOn = new MeshBasicMaterial({ color: "#ffb454" });
export const tickOff = new MeshBasicMaterial({
  color: "#ffffff",
  transparent: true,
  opacity: 0.22,
});

export function createTimerRing(radius = 0.12): Group {
  const tick = new BoxGeometry(0.004, 0.018, 0.004);
  const ring = new Group();
  for (let i = 0; i < TICKS; i += 1) {
    // 12時から時計回りに並べる
    const angle = (i / TICKS) * Math.PI * 2;
    const mesh = new Mesh(tick, tickOff);
    mesh.position.set(Math.sin(angle) * radius, Math.cos(angle) * radius, 0);
    mesh.rotation.z = -angle;
    ring.add(mesh);
  }
  return ring;
}
