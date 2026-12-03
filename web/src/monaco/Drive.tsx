// The CG 27 on the Monaco lap: simple but grounded vehicle physics, barrier contact, lap timing and cameras.
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { F1Car, Paddock } from "../game/Car";
import { input } from "../game/input";
import { useGame } from "../game/store";
import { TRACK_W, sideOf, type Monaco } from "./data";
import type { PlacedStop } from "./stops";
import { look } from "./post";

export type CamMode = "chase" | "onboard" | "tv" | "heli";
export const CAM_MODES: CamMode[] = ["chase", "onboard", "tv", "heli"];

/** Telemetry shared with the DOM HUD (mutated every frame, read by a rAF loop). */
export const tele = {
  kmh: 0,
  gear: 1,
  rpm: 0,
  lapMs: 0,
  lastMs: 0,
  bestMs: 0,
  lap: 1,
  x: 0,
  z: 0,
  idx: 0,
  next: "",
  nextM: 0,
  contact: 0,
  /** 0..1, for the engine sound */
  throttle: 0,
  tunnel: 0,
  kerb: 0,
};

const VMAX = 36; // m/s, ~130 km/h: a relaxed tour of the lap, not a race pace
const BRAKE = 26; // m/s^2, ~2.7 g, scaled to the gentler top speed
const GRIP = 38; // m/s^2 lateral, ~3.9 g
const WHEELBASE = 3.6;
const STEER_MAX = 0.55;
const LAT_ASSIST = 22; // m/s^2 the corner assist plans for (below the tyres' real limit, so it feels safe)
const ASSIST_BRAKE = 14; // m/s^2 the assist allows for slowing before a bend
const CLAMP = TRACK_W / 2 + 0.2; // car centre may ride the kerbs, not the Armco
const SCALE = 1; // F1Model is built in real metres: 5.6 m long, 2 m wide

const STAND_SCALE = 0.5; // Chirag beside the car, roughly human height next to a real-size car
const v3 = new THREE.Vector3();
const wrap = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const side = new THREE.Vector3();

export default function Drive({
  m,
  cam,
  stops,
}: {
  m: Monaco;
  cam: CamMode;
  stops: PlacedStop[];
}) {
  const phase = useGame((g) => g.phase);
  const resetToken = useGame((g) => g.resetToken);
  const driving = phase === "racing";
  const { pts, tans, corners } = m.track;
  const n = pts.length;
  const car = useRef<THREE.Group>(null);
  const { camera } = useThree();
  const s = useMemo(
    () => ({
      x: 0,
      z: 0,
      heading: 0,
      speed: 0,
      steer: 0,
      idx: 0,
      lapStart: 0,
      started: false,
      armed: false,
      camPos: new THREE.Vector3(),
      camLook: new THREE.Vector3(),
      t: 0,
      tunnel: 0,
      kerb: 0,
      adapt: 0,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m],
  );
  // grid slot: a few metres behind the line, so the first crossing arms the lap clock
  const toGrid = () => {
    const i = n - 12;
    const t = tans[i];
    sideOf(t, side);
    s.x = pts[i].x + side.x * 2.2;
    s.z = pts[i].z + side.z * 2.2;
    s.heading = Math.atan2(t.x, t.z);
    s.speed = 0;
    s.steer = 0;
    s.idx = i;
    s.started = false;
    s.armed = false;
    tele.lapMs = 0;
    tele.lap = 1;
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(toGrid, [m, resetToken]);

  // dev-only handle for inspecting the circuit from the console
  if (import.meta.env.DEV) (window as any).__mc = { s, m };


  // TV camera rigs: a crane above the street ~30 m before each corner, so it never sits inside a building
  const rigs = useMemo(
    () =>
      corners
        .filter((c) => !m.track.inTunnel((c.i - 15 + n) % n))
        .map((c) => {
          const k = (c.i - 15 + n) % n;
          const p = pts[k];
          sideOf(tans[k], side);
          const sgn = c.i % 2 ? 1 : -1;
          return {
            i: c.i,
            pos: new THREE.Vector3(
              p.x + side.x * sgn * 3,
              p.y + 22,
              p.z + side.z * sgn * 3,
            ),
          };
        }),
    [corners, pts, tans, n, m],
  );

  useEffect(() => {
    if (!driving) s.started = false;
    if (driving && !s.started) {
      s.started = true;
      s.lapStart = performance.now();
      tele.lapMs = 0;
    }
  }, [driving, s]);

  const nearestIdx = (x: number, z: number, from: number, span: number) => {
    let best = from;
    let bd = Infinity;
    for (let k = -span; k <= span; k++) {
      const i = (from + k + n) % n;
      const d = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  };

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 1 / 30);
    s.t += dt;
    const g = car.current;
    if (!g) return;

    // ---------------- physics
    if (phase !== "intro") {
      if (input.reset && driving) {
        const t = tans[s.idx];
        s.x = pts[s.idx].x;
        s.z = pts[s.idx].z;
        s.heading = Math.atan2(t.x, t.z);
        s.speed = 0;
        input.reset = false;
      }
      const steerIn = driving ? (input.left ? 1 : 0) - (input.right ? 1 : 0) : 0;
      const v = s.speed;
      const ds = m.track.lap / n;

      // driving line assist: aim at a point down the road (keeping your lane, but off the Armco),
      // so a keyboard tap turns into a smooth line instead of a zig-zag
      let assist = 0;
      if (v > 2) {
        const i0 = s.idx;
        sideOf(tans[i0], side);
        const lat0 = (s.x - pts[i0].x) * side.x + (s.z - pts[i0].z) * side.z;
        const keep = THREE.MathUtils.clamp(lat0, -(TRACK_W / 2 - 1.6), TRACK_W / 2 - 1.6);
        const k = (i0 + Math.round(Math.max(7, (v * 0.55) / ds))) % n;
        sideOf(tans[k], v3);
        const ax = pts[k].x + v3.x * keep - s.x;
        const az = pts[k].z + v3.z * keep - s.z;
        const diff = wrap(Math.atan2(ax, az) - s.heading);
        if (Math.abs(diff) < Math.PI / 2) assist = THREE.MathUtils.clamp(diff * 1.8, -1, 1);
      }
      const target = steerIn !== 0 ? THREE.MathUtils.clamp(steerIn + assist * 0.15, -1, 1) : assist * 0.45;
      // keys ramp the wheel in quickly and let it centre a little faster
      const rate = steerIn !== 0 ? 7 : 9;
      s.steer += (target - s.steer) * Math.min(1, dt * rate);

      // corner speed assist: look ahead along the lap and lift (then brake gently) if the next bend
      // can't be taken at this speed, so the car arrives at the apex instead of the wall
      let cornerCap = VMAX;
      if (driving && v > 8) {
        const look = Math.round((v * 2.2) / ds);
        for (let j = 2; j < look; j += 3) {
          const i1 = (s.idx + j) % n;
          const i2 = (i1 + 8) % n;
          const turn = Math.acos(THREE.MathUtils.clamp(tans[i1].x * tans[i2].x + tans[i1].z * tans[i2].z, -1, 1));
          if (turn < 0.02) continue;
          const r = (8 * ds) / turn;
          const vCorner = Math.sqrt(LAT_ASSIST * r);
          cornerCap = Math.min(cornerCap, Math.sqrt(vCorner * vCorner + 2 * ASSIST_BRAKE * j * ds));
        }
      }
      const over = v - cornerCap;
      const throttle = driving && input.up && over < 0 ? 1 : 0;
      tele.throttle = throttle;
      // after the flag the car coasts to a stop on its own
      const brakeIn = driving ? (input.down ? 1 : 0) : s.speed > 0.5 ? 0.35 : 0;
      const brake = Math.max(brakeIn, over > 3 ? Math.min(0.3, over / 20) : 0);
      const drag = 0.00072 * v * v + 0.4;
      let a = throttle * 7 * Math.max(0, 1 - (v / VMAX) ** 2.2) - drag;
      if (brake)
        a = v > 0.5 ? -BRAKE * brake * (0.55 + 0.45 * Math.min(1, v / 25)) - drag : -6;
      s.speed = Math.max(-8, Math.min(VMAX, v + a * dt));
      if (!throttle && !brake && Math.abs(s.speed) < 0.3) s.speed = 0;
      // bicycle-model yaw, capped by tyre grip
      const steerAngle = s.steer * STEER_MAX * (1 / (1 + Math.abs(v) / 38));
      let yaw = (s.speed * Math.tan(steerAngle)) / WHEELBASE;
      const cap = GRIP / Math.max(4, Math.abs(s.speed));
      yaw = Math.max(-cap, Math.min(cap, yaw));
      s.heading += yaw * dt;
      s.x += Math.sin(s.heading) * s.speed * dt;
      s.z += Math.cos(s.heading) * s.speed * dt;
    }

    // ---------------- track frame
    const prev = s.idx;
    s.idx = nearestIdx(s.x, s.z, s.idx, 14);
    const p = pts[s.idx];
    const t = tans[s.idx];
    sideOf(t, side);
    const lat = (s.x - p.x) * side.x + (s.z - p.z) * side.z;
    tele.contact = Math.max(0, tele.contact - dt * 3);
    if (Math.abs(lat) > CLAMP) {
      const over = lat - Math.sign(lat) * CLAMP;
      s.x -= side.x * over;
      s.z -= side.z * over;
      // scrub speed and align with the barrier
      s.speed *= 1 - Math.min(0.5, dt * (0.8 + Math.abs(over) * 3));
      const along = Math.atan2(t.x, t.z);
      let d = along - s.heading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      if (Math.abs(d) < Math.PI / 2) s.heading += d * Math.min(1, dt * 6);
      tele.contact = 1;
    }

    // height + pitch from the road
    const q = pts[(s.idx + 1) % n];
    const o = pts[(s.idx - 1 + n) % n];
    const fwd = (s.x - p.x) * t.x + (s.z - p.z) * t.z;
    const seg = fwd >= 0 ? q : o;
    const segLen = Math.max(0.1, Math.hypot(seg.x - p.x, seg.z - p.z));
    const y = p.y + ((seg.y - p.y) * Math.abs(fwd)) / segLen;
    const slope = (q.y - o.y) / Math.max(0.1, Math.hypot(q.x - o.x, q.z - o.z));
    g.position.set(s.x, y + 0.06 + Math.sin(s.t * 57) * 0.012 * s.kerb, s.z);
    const pitch =
      -Math.atan(slope) * Math.cos(s.heading - Math.atan2(t.x, t.z));
    g.rotation.set(
      pitch,
      s.heading,
      -s.steer * Math.min(1, s.speed / 30) * 0.03,
      "YXZ",
    );

    // ---------------- lap timing
    if (driving && s.started) {
      const now = performance.now();
      if (prev > n - 40 && s.idx < 40 && s.speed > 0) {
        if (s.armed) {
          useGame.getState().crossLine();
          const lap = now - s.lapStart;
          tele.lastMs = lap;
          tele.bestMs = tele.bestMs ? Math.min(tele.bestMs, lap) : lap;
          tele.lap += 1;
        }
        s.armed = true;
        s.lapStart = now;
      }
      tele.lapMs = now - s.lapStart;
      // career stops: driving under a gantry opens its card
      const step = (s.idx - prev + n) % n;
      if (step > 0 && step < 30) {
        for (const st of stops) {
          const d = (st.i - prev + n) % n;
          if (d > 0 && d <= step) {
            const g = useGame.getState();
            if (!g.visited.includes(st.stop.id)) g.visit(st.stop.id);
          }
        }
      }
    }
    tele.kmh = Math.abs(s.speed) * 3.6;
    const gears = [0, 30, 50, 70, 90, 108, 122, 999];
    let gear = 1;
    while (gear < 8 && tele.kmh > gears[gear]) gear++;
    tele.gear = s.speed < -0.5 ? -1 : gear;
    const lo = gears[gear - 1] ?? 0;
    const hi = gears[gear] ?? 140;
    tele.rpm = Math.min(
      1,
      0.35 + (0.65 * (tele.kmh - lo)) / Math.max(1, Math.min(hi, 135) - lo),
    );
    tele.x = s.x;
    tele.z = s.z;
    tele.idx = s.idx;
    const nextC = corners.find((c) => c.i > s.idx + 2) ?? corners[0];
    tele.next = nextC.name;
    tele.nextM = ((nextC.i - s.idx + n) % n) * (m.track.lap / n);

    // ---------------- camera
    const cam3 = camera as THREE.PerspectiveCamera;
    const fwdV = v3.set(Math.sin(s.heading), 0, Math.cos(s.heading));
    let fov: number;
    if (!driving) {
      // intro and podium: a slow orbit around the car and Chirag standing beside it, harbour behind
      const a = s.heading - Math.PI * 0.28 + Math.sin(s.t * 0.12) * 0.4;
      const r = phase === "finished" ? 11 : 13;
      s.camPos.set(s.x + Math.sin(a) * r, y + 2.6, s.z + Math.cos(a) * r);
      s.camLook.set(s.x - Math.cos(s.heading) * 1.2, y + 1.3, s.z + Math.sin(s.heading) * 1.2);
      // aim left of the subject so the car and Chirag sit in the right half, clear of the intro card
      const dx = s.camLook.x - s.camPos.x;
      const dz = s.camLook.z - s.camPos.z;
      const dl = Math.hypot(dx, dz) || 1;
      const off = window.innerWidth > 640 ? 2.6 : 0;
      s.camLook.x += (dz / dl) * off;
      s.camLook.z -= (dx / dl) * off;
      cam3.position.lerp(s.camPos, s.t < 0.1 ? 1 : Math.min(1, dt * 1.5));
      fov = 38;
    } else if (cam === "chase") {
      const back = 8.5 + Math.min(3, s.speed / 12);
      s.camPos.set(s.x - fwdV.x * back, y + 2.9, s.z - fwdV.z * back);
      s.camLook.set(s.x + fwdV.x * 8, y + 1.1, s.z + fwdV.z * 8);
      cam3.position.lerp(s.camPos, Math.min(1, dt * 7));
      fov = 58 + Math.min(12, s.speed / 3);
    } else if (cam === "onboard") {
      // T-cam above the airbox, bolted to the car: it pitches and rolls with the chassis
      g.updateMatrixWorld();
      g.localToWorld(s.camPos.set(0, 1.85, -1.1));
      g.localToWorld(s.camLook.set(0, 0.9, 24));
      cam3.position.copy(s.camPos);
      fov = 72 + Math.min(10, s.speed / 4);
    } else if (cam === "heli") {
      s.camPos.set(s.x - fwdV.x * 45, y + 55, s.z - fwdV.z * 45);
      s.camLook.set(s.x + fwdV.x * 10, y, s.z + fwdV.z * 10);
      cam3.position.lerp(s.camPos, Math.min(1, dt * 2.5));
      fov = 50;
    } else {
      // TV: the nearest corner rig (looking ahead or behind), zooming with distance
      let best = rigs[0];
      let bd = Infinity;
      for (const r of rigs) {
        const d = r.pos.distanceToSquared(g.position);
        if (d < bd) {
          bd = d;
          best = r;
        }
      }
      cam3.position.lerp(best.pos, Math.min(1, dt * 12));
      s.camLook.copy(g.position).setY(y + 0.8);
      fov = THREE.MathUtils.clamp(2400 / Math.max(20, Math.sqrt(bd)), 12, 55);
    }
    // road feel: a fine buzz that grows with speed, and a hard chatter riding the kerbs
    const onKerb = Math.abs(lat) > TRACK_W / 2 - 0.25 && Math.abs(s.speed) > 3 ? 1 : 0;
    s.kerb += (onKerb - s.kerb) * Math.min(1, dt * 12);
    tele.kerb = s.kerb;
    if (driving && (cam === "chase" || cam === "onboard")) {
      const sp = Math.min(1, Math.abs(s.speed) / VMAX);
      const amp = (cam === "onboard" ? 0.018 : 0.01) * sp * sp + s.kerb * (cam === "onboard" ? 0.045 : 0.03);
      const tt = s.t * 41;
      cam3.position.y += Math.sin(tt) * Math.sin(tt * 1.7 + 1.3) * amp;
      cam3.position.x += Math.sin(tt * 1.3 + 0.7) * amp * 0.5;
    }
    // dev-only: window.__mc.orbit = [angleRad, dist, height, x?, z?, y?] parks the camera around the car for inspection
    const orbit = import.meta.env.DEV ? ((window as any).__mc?.orbit as number[] | undefined) : undefined;
    if (orbit && driving) {
      const [a, d, h, tx = s.x, tz = s.z, ty = y] = orbit;
      cam3.position.set(tx + Math.sin(s.heading + a) * d, ty + h, tz + Math.cos(s.heading + a) * d);
      cam3.lookAt(tx, ty + 0.5, tz);
      cam3.fov = 35;
      cam3.updateProjectionMatrix();
      return;
    }
    cam3.fov += (fov - cam3.fov) * Math.min(1, dt * 3);
    cam3.updateProjectionMatrix();
    if (!driving) {
      cam3.lookAt(s.camLook);
    } else {
      const look =
        (cam3.userData.look as THREE.Vector3 | undefined) ?? s.camLook.clone();
      if (cam === "onboard") look.copy(s.camLook);
      else look.lerp(s.camLook, Math.min(1, dt * (cam === "tv" ? 10 : 9)));
      cam3.userData.look = look;
      cam3.lookAt(look);
    }

    // inside the tunnel the sky no longer lights the car: ease ambient and reflections down (and back up
    // at the exit) instead of a hard switch
    let toPortal = Infinity;
    for (const [ta, tb] of m.track.tunnel)
      if (s.idx >= ta && s.idx <= tb) toPortal = Math.min(s.idx - ta, tb - s.idx);
    const inside = toPortal === Infinity ? 0 : Math.min(1, toPortal / 12);
    s.tunnel += (inside - s.tunnel) * Math.min(1, dt * 3);
    tele.tunnel = s.tunnel;
    const sky = state.scene.getObjectByName("sky") as THREE.HemisphereLight | undefined;
    if (sky) sky.intensity = 0.7 * (1 - 0.65 * s.tunnel);
    (state.scene as any).environmentIntensity = 0.6 * (1 - 0.7 * s.tunnel);
    // eye adaptation: the eye opens up in the dark tunnel (quickly) and closes again only slowly after
    // the exit, so the harbour flares white for a moment before it settles
    const rate = s.tunnel > s.adapt ? 1.4 : 0.55;
    s.adapt += (s.tunnel - s.adapt) * Math.min(1, dt * rate);
    look.exposure = 0.95 * (1 + 1.1 * s.adapt);

    // keep the sun's shadow box on whatever we are looking at
    const sun = state.scene.getObjectByName("sun") as
      THREE.DirectionalLight | undefined;
    if (sun) {
      const focus = g.position;
      sun.target.position.copy(focus);
      sun.position.copy(focus).add(SUN_DIR.clone().multiplyScalar(400));
      sun.target.updateMatrixWorld();
    }
  });

  return (
    <group ref={car}>
      <F1Car
        kmh={() => tele.kmh}
        scale={SCALE}
        gloss
      />
      <Paddock position={[-2.4, 0, 0.6]} rotation={[0, -0.5, 0]} scale={STAND_SCALE} />
    </group>
  );
}

/** Late-afternoon Riviera sun from the south-west, low enough to throw long shadows down the streets. */
export const SUN_DIR = new THREE.Vector3(-0.6, 0.42, 0.62).normalize();
