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
import { quality } from "./quality";

// without sky reflections (weak GPUs) the sky light carries the ambient fill they gave, so it runs brighter
const LITE = !quality().reflections;
const SKY_FILL = LITE ? 1.5 : 1;
// the reflections also brought the blue of the sky into every shadow; without them the warm sky light alone
// turned the city orange, so it is cooled towards that blue instead
const LITE_SKY = new THREE.Color("#9fb7d4");
const LITE_GROUND = new THREE.Color("#8a8780");
import { ghost, ghostRec, saveGhost } from "./ghost";
import { SUN, dusk, moodNow } from "./mood";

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
  /** 0..1, how hard the tyres are working sideways (squeal near 1) */
  slip: 0,
  /** 0..1, the wheels locking under hard braking at speed (skid marks, smoke) */
  lock: 0,
  /** 0..1, how much open water there is around the car (harbour sounds) */
  sea: 0,
  /** 0..1, grinding along the Armco (scrape sound, sparks) */
  scrape: 0,
  /** 0..1, set on the frame the car hits the barrier, scaled by speed (thud) */
  hit: 0,
  /** which side the barrier is on: +1 left, -1 right */
  wall: 1,
  y: 0,
  heading: 0,
  /** the lap clock is running (the car has crossed the line once) */
  timing: false,
};
// the best lap survives reloads, with its ghost
tele.bestMs = ghost.best?.ms ?? 0;

const VMAX = 36; // m/s, ~130 km/h: a relaxed tour of the lap, not a race pace
const BRAKE = 26; // m/s^2, ~2.7 g, scaled to the gentler top speed
const GRIP = 38; // m/s^2 lateral, ~3.9 g
const WHEELBASE = 3.6;
const STEER_MAX = 0.55;
const LAT_ASSIST = 22; // m/s^2 the corner assist plans for (below the tyres' real limit, so it feels safe)
// hands off, the car plans bends well inside the grip, so it never slides (no squeal, no tyre smoke)
const LAT_AUTO = 16;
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
// visitors who ask for reduced motion get a steady camera: no road buzz, kerb chatter or impact jolt
const calm = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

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
      jolt: 0,
      /** smoothed longitudinal and lateral acceleration (m/s^2), for the body's pitch and roll */
      accel: 0,
      latA: 0,
      prevSpeed: 0,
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
    tele.timing = false;
    ghostRec.reset();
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
      s.lapStart = s.t;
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

  const resume = useRef(false);
  useEffect(() => {
    const change = () => { resume.current = true; };
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, []);

  useFrame((state, rawDt) => {
    const g = car.current;
    if (!g || document.hidden) return;
    if (resume.current) { resume.current = false; return; }
    // Bound work after a stall. The clock and ghost advance by the same amount as the car.
    const frame = Math.min(rawDt, 0.25);
    const steps = Math.max(1, Math.ceil(frame * 60));
    let dt = frame / steps;
    for (let step = 0; step < steps; step++) {
      s.t += dt;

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

        // driving line: aim at a point down the road. Hands off, the car steers itself back to the middle
        // of the road and round every bend (so throttle alone drives the lap); with a key held it keeps
        // your lane, off the Armco, so a tap turns into a smooth line instead of a zig-zag
        let assist = 0;
        let auto = 0;
        let autoKappa = 0;
        if (v > 2) {
          const i0 = s.idx;
          sideOf(tans[i0], side);
          const lat0 = (s.x - pts[i0].x) * side.x + (s.z - pts[i0].z) * side.z;
          const keep = steerIn !== 0 ? THREE.MathUtils.clamp(lat0, -(TRACK_W / 2 - 1.6), TRACK_W / 2 - 1.6) : 0;
          const k = (i0 + Math.round(Math.max(7, (v * (steerIn !== 0 ? 0.55 : 0.7)) / ds))) % n;
          sideOf(tans[k], v3);
          const ax = pts[k].x + v3.x * keep - s.x;
          const az = pts[k].z + v3.z * keep - s.z;
          const diff = wrap(Math.atan2(ax, az) - s.heading);
          if (Math.abs(diff) < Math.PI / 2) {
            assist = THREE.MathUtils.clamp(diff * 1.8, -1, 1);
            // hands off: pure pursuit, the arc through the aim point. Turning the wheel only as far as that
            // arc needs keeps the tyres inside their grip (a proportional pull went to full lock and slid)
            const kappa = (2 * Math.sin(diff)) / Math.max(4, Math.hypot(ax, az));
            autoKappa = Math.abs(kappa);
            auto = THREE.MathUtils.clamp(Math.atan(kappa * WHEELBASE) / (STEER_MAX / (1 + v / 38)), -1, 1);
          }
        }
        const target = steerIn !== 0 ? THREE.MathUtils.clamp(steerIn + assist * 0.15, -1, 1) : auto;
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
            const vCorner = Math.sqrt((steerIn !== 0 ? LAT_ASSIST : LAT_AUTO) * r);
            cornerCap = Math.min(cornerCap, Math.sqrt(vCorner * vCorner + 2 * ASSIST_BRAKE * j * ds));
          }
        }
        // hands off, also respect the bend the car is turning through right now (the look-ahead above
        // reads tight corners like Portier and the harbour hairpin as gentler than they are)
        if (driving && steerIn === 0 && autoKappa > 1e-3) cornerCap = Math.min(cornerCap, Math.max(9, Math.sqrt(LAT_AUTO / autoKappa)));
        const over = v - cornerCap;
        const throttle = driving && input.up && over < 0 ? 1 : 0;
        tele.throttle = throttle;
        // after the flag the car coasts to a stop on its own
        const brakeIn = driving ? (input.down ? 1 : 0) : s.speed > 0.5 ? 0.35 : 0;
        // the corner plan assumes ASSIST_BRAKE (~0.55 of full brakes at speed); a weaker cap arrived too fast
        // and slid through the harbour hairpin. 0.6 stays under the 0.9 that locks the wheels.
        const brake = Math.max(brakeIn, over > 1 ? Math.min(0.6, over / 10) : 0);
        // drag always opposes the direction of travel (a reversing car slows too, it doesn't creep backwards)
        const drag = (0.00072 * v * v + 0.4) * Math.sign(v);
        // |v|: a negative number to the power 2.2 is NaN, which used to break the car after reversing
        let a = throttle * 7 * Math.max(0, 1 - (Math.abs(v) / VMAX) ** 2.2) - drag;
        if (brake)
          a = v > 0.5 ? -BRAKE * brake * (0.55 + 0.45 * Math.min(1, v / 25)) - drag : -6;
        s.speed = Math.max(-8, Math.min(VMAX, v + a * dt));
        if (!throttle && !brake && Math.abs(s.speed) < 0.3) s.speed = 0;
        if (!Number.isFinite(s.speed)) s.speed = 0;
        // full brakes at speed lock the fronts for a moment: rubber on the road and a puff of smoke
        tele.lock = brake >= 0.9 && v > 14 ? Math.min(1, (v - 14) / 12) : 0;
        // bicycle-model yaw, capped by tyre grip
        const steerAngle = s.steer * STEER_MAX * (1 / (1 + Math.abs(v) / 38));
        let yaw = (s.speed * Math.tan(steerAngle)) / WHEELBASE;
        const cap = GRIP / Math.max(4, Math.abs(s.speed));
        yaw = Math.max(-cap, Math.min(cap, yaw));
        // lateral load against what the tyres can give: the squeal starts well before the grip runs out
        tele.slip = Math.min(1, Math.abs(s.speed * yaw) / (GRIP * 0.75));
        s.latA += (s.speed * yaw - s.latA) * Math.min(1, dt * 6);
        s.heading += yaw * dt;
        s.x += Math.sin(s.heading) * s.speed * dt;
        s.z += Math.cos(s.heading) * s.speed * dt;
      }

      // dev-only: window.__mc.pose = track sample parks the car on the centre line there, pointing down the
      // road at a steady speed, and snaps the chase camera behind it (frame capture for the scroll lap)
      const pose = import.meta.env.DEV ? ((window as any).__mc?.pose as number | undefined) : undefined;
      if (pose !== undefined && driving) {
        const i = ((Math.round(pose) % n) + n) % n;
        const a = pts[(i - 2 + n) % n];
        const b = pts[(i + 6) % n];
        s.x = pts[i].x;
        s.z = pts[i].z;
        s.idx = i;
        s.heading = Math.atan2(b.x - a.x, b.z - a.z);
        s.speed = 25;
        // a jump between poses is not a slide: no squeal, smoke or rubber
        tele.slip = 0;
        tele.lock = 0;
      }

      // ---------------- track frame
      const prev = s.idx;
      s.idx = nearestIdx(s.x, s.z, s.idx, 14);
      const p = pts[s.idx];
      const t = tans[s.idx];
      sideOf(t, side);
      const lat = (s.x - p.x) * side.x + (s.z - p.z) * side.z;
      tele.contact = Math.max(0, tele.contact - dt * 3);
      tele.hit = 0;
      let scrape = 0;
      if (Math.abs(lat) > CLAMP) {
        // the first frame against the wall is the impact; staying on it is a scrape
        if (tele.contact < 0.5 && Math.abs(s.speed) > 4) {
          tele.hit = Math.min(1, Math.abs(s.speed) / 25);
          s.jolt = Math.max(s.jolt, tele.hit);
        }
        scrape = Math.min(1, Math.abs(s.speed) / 20);
        tele.wall = Math.sign(lat) || 1;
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
      tele.scrape += (scrape - tele.scrape) * Math.min(1, dt * 10);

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
      // weight transfer: the nose dips under braking and lifts a touch on the throttle, and the body leans
      // to the outside of the bend (stiff, like a real single-seater: a degree or so at the limit)
      const along = (s.speed - s.prevSpeed) / Math.max(dt, 1e-3);
      s.prevSpeed = s.speed;
      s.accel += (THREE.MathUtils.clamp(along, -30, 12) - s.accel) * Math.min(1, dt * 8);
      const dive = calm ? 0 : -s.accel * 0.0009;
      const lean = calm ? 0 : -(s.latA / GRIP) * 0.035;
      g.rotation.set(pitch + dive, s.heading, lean, "YXZ");

      // ---------------- lap timing
      if (driving && s.started) {
        const now = s.t;
        if (prev > n - 40 && s.idx < 40 && s.speed > 0) {
          if (s.armed) {
            const lap = (now - s.lapStart) * 1000;
            useGame.getState().crossLine(lap);
            tele.lastMs = lap;
            tele.bestMs = tele.bestMs ? Math.min(tele.bestMs, lap) : lap;
            tele.lap += 1;
            saveGhost(lap);
          }
          s.armed = true;
          s.lapStart = now;
          ghostRec.reset();
        }
        tele.lapMs = s.armed ? (now - s.lapStart) * 1000 : 0;
        tele.timing = s.armed;
        if (s.armed) ghostRec.push(tele.lapMs, s.x, y, s.z, s.heading);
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
      // how much of the ground within ~70 m is water, sampled on a ring a few times a second
      if (Math.floor(s.t * 4) !== Math.floor((s.t - dt) * 4)) {
        let wet = 0;
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          const r = k % 2 ? 70 : 35;
          if (m.isSea(s.x + Math.sin(a) * r, s.z + Math.cos(a) * r)) wet++;
        }
        tele.sea = wet / 12;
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
      tele.y = y;
      tele.heading = s.heading;
      tele.idx = s.idx;
      const nextC = corners.find((c) => c.i > s.idx + 2) ?? corners[0];
      tele.next = nextC.name;
      tele.nextM = ((nextC.i - s.idx + n) % n) * (m.track.lap / n);

      // Update the camera and lighting only once per rendered frame.
      if (step + 1 < steps && useGame.getState().phase === phase) continue;
      dt = frame;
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
        if (pose !== undefined) cam3.position.copy(s.camPos);
        else cam3.position.lerp(s.camPos, Math.min(1, dt * 7));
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
      if (driving && !calm && (cam === "chase" || cam === "onboard")) {
        const sp = Math.min(1, Math.abs(s.speed) / VMAX);
        const amp = (cam === "onboard" ? 0.018 : 0.01) * sp * sp + s.kerb * (cam === "onboard" ? 0.045 : 0.03);
        const tt = s.t * 41;
        cam3.position.y += Math.sin(tt) * Math.sin(tt * 1.7 + 1.3) * amp;
        cam3.position.x += Math.sin(tt * 1.3 + 0.7) * amp * 0.5;
      }
      // a hit on the Armco jolts the camera, then it settles
      s.jolt = Math.max(0, s.jolt - dt * 2.5);
      if (driving && !calm && s.jolt > 0 && cam !== "heli") {
        const j = s.jolt * s.jolt * (cam === "onboard" ? 0.22 : 0.14);
        cam3.position.x += Math.sin(s.t * 63) * j;
        cam3.position.y += Math.sin(s.t * 51 + 2) * j * 0.7;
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
      const md = moodNow();
      if (sky) {
        // the sky's cool blue gives way to the warm sodium strips overhead
        sky.intensity = md.hemiIntensity * SKY_FILL * (1 - 0.35 * s.tunnel);
        sky.color.set(md.hemiSky).lerp(LITE_SKY, LITE ? 0.5 : 0).lerp(TUNNEL_SKY, s.tunnel);
        sky.groundColor.set(md.hemiGround).lerp(LITE_GROUND, LITE ? 0.45 : 0).lerp(TUNNEL_GROUND, s.tunnel);
      }
      (state.scene as any).environmentIntensity = 0.6 * (1 - 0.92 * s.tunnel) * (md.end ? 1 - 0.45 * dusk.t : 1); // no blue sky to reflect underground
      // eye adaptation: the eye opens up in the dark tunnel (quickly) and closes again only slowly after
      // the exit, so the harbour flares white for a moment before it settles. Kept modest: exposure is
      // applied before bloom, and a big boost pushes the whole frame past the bloom threshold into a haze
      const rate = s.tunnel > s.adapt ? 1.4 : 0.55;
      s.adapt += (s.tunnel - s.adapt) * Math.min(1, dt * rate);
      look.exposure = md.exposure * (1 + 0.5 * s.adapt);

      // keep the sun's shadow box on whatever we are looking at
      const sun = state.scene.getObjectByName("sun") as
        THREE.DirectionalLight | undefined;
      if (sun) {
        const focus = g.position;
        sun.target.position.copy(focus);
        sun.position.copy(focus).add(SUN_DIR.clone().multiplyScalar(400));
        sun.target.updateMatrixWorld();
      }
      break;
    }
  });

  return (
    <group ref={car} name="player-car">
      <F1Car
        kmh={() => tele.kmh}
        scale={SCALE}
        gloss
      />
      <Paddock position={[-2.4, 0, 0.6]} rotation={[0, -0.5, 0]} scale={STAND_SCALE} />
      {!quality().realShadows && <BlobShadow />}
    </group>
  );
}

/** Soft painted shadow under the car, for weak GPUs that run without real-time shadow maps (quality.realShadows):
 *  without it the car floats above the road. One transparent quad, so it costs next to nothing. */
function BlobShadow() {
  const material = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 128;
    const x = c.getContext("2d")!;
    x.scale(1, 2); // stretch a round falloff into the car's long footprint
    const g = x.createRadialGradient(32, 32, 4, 32, 32, 32);
    g.addColorStop(0, "rgba(0,0,0,0.62)");
    g.addColorStop(0.55, "rgba(0,0,0,0.38)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    // drawn over the road (which uses polygon offsets down to -8), never writing depth
    return new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -12 });
  }, []);
  useEffect(() => () => { material.map?.dispose(); material.dispose(); }, [material]);
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.03} renderOrder={5} material={material}>
      <planeGeometry args={[2.7, 6.4]} />
    </mesh>
  );
}

/** Direction towards the sun; set by the lighting mood (mood.ts), late-afternoon south-west by default. */
export const SUN_DIR = SUN;
const TUNNEL_SKY = new THREE.Color("#ffc98a");
const TUNNEL_GROUND = new THREE.Color("#3a3026");
