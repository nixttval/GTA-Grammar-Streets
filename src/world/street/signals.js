// Traffic signals: a mast-arm pole on every corner of every intersection, three-light heads over
// the lanes, a post-mounted head, pedestrian signals, street-name panels, push buttons, and one
// controller cabinet per intersection. Lamps cycle green / amber / red in update(dt).
//
// Exported kit (Phase 1, for levels whose junctions are not the TS grid: Brisbane builds its own signal records).
// All positions and heights are absolute (on a hill pass the ground y), all facings any unit vector (fx, fz).
//   signalKit(ctx, o = {}) -> kit           ctx = { G, B: Bufs, atlas: { uv } }; o.uv = ctx.atlas.uv (needs lens, hand,
//       walk, plaque), o.lights = '@signal_lights' (lens buffer key, vertex-coloured, uv'd), o.signs = '@signs',
//       o.back = '@sign_back', o.border = '@plate_edge' (backplate border key; null for none), o.hand = 'hand' and
//       o.walk = 'walk' (uv keys of the ped figures: 'au_stand' / 'au_walk' on the AU page), o.plaque = 'plaque'
//       (push-button face: 'au_button'), o.cat = 'signal'
//     kit.head(S, axis, x, y, z, fx, fz, ho = {})   three-aspect head centred at (x, y, z). Lenses go to S.lenses as
//         { start, count, kind: 'veh', axis, lamp } and a glow light to S.glows as { light, axis, y }. axis is what the
//         plan reads the state from: 'ew' / 'ns' (TS) or a phase index 0, 1, 2 ... ho.housing = buffer key,
//         ho.board = !S.terminal (backplate), ho.border = o.border, ho.glow = true
//     kit.pedHead(S, axis, x, y, z, fx, fz)       pedestrian head: lenses { kind: 'hand' | 'walk', axis } (axis: the
//         phase whose walk it shows, 'ew' / 'ns' or an index)
//     kit.pole(x, y0, z, h, tall, po = {})        pole with base, bolts and cap; collider po.collide = { y0, y1 }
//         (default y0 - 0.3 .. y0 + h; TS passes 0 .. h) or false
//     kit.armY(y0) -> ya(u)                       the mast arm's rising profile (u 0..1 along it)
//     kit.mastArm(x, z, ax, az, len, ya)          arm tube, clamp and end cap along unit (ax, az)
//     kit.blade(px, pz, y, along, nrm, off, uv, bo = {})   double-sided street-name blade parallel to its street,
//         bracketed to the pole at (px, pz); bo.signs = o.signs (buffer key: a name page of its own), bo.w = 0.94,
//         bo.h = 0.138
//     kit.pushButton(px, pz, y0, fx, fz, bo = {})  button box and plaque on the side facing the waiting pedestrian
//         ((fx, fz) faces the crossing); bo.plaque = o.plaque || 'plaque' uv key
//   makeSignalPlan(ctx, o = {}) -> { update(dt), stateAt(S, t), apply(S) }   the timing, for any number of phases.
//       o.signals = ctx.signals, o.time0 = 31, o.lensAttr = () => colour attribute of the lens mesh (default the TS
//       ctx.meshes['@signal_lights']), o.tint = { hand: HAND, walk: WALK } (AU: AU_PED_TINT, street/atlas_au.js),
//       o.walkClear = 8 s, o.timing = TS two-phase [{ green 20, amber 3.5, red 2 }, { green 19, amber 3.5, red 2 }];
//       a signal may carry its own S.timing. Each frame sets S.ph[k] ('green' | 'amber' | 'red') and S.walk[k]
//       (0 don't walk, 1 walk, 2 flashing) per phase, the TS aliases S.ew = ph[0], S.ns = ph[1], S.walkEW, S.walkNS,
//       and S.t. Registers update in ctx.updaters when that list exists. A signal with S.phaseOf / S.walkPhase (from
//       armPhases) also gets S.stateForArm(i), S.walkForArm(i) and S.stateForHeading(h); one without S.stateFor gets
//       stateFor('x' | 'z') = phase 0 | 1.
//   armPhases(bearings, tol = 35 deg) -> { phases: [[arm, ...]], phaseOf: [], walkPhase: [], bearings }   (spread it
//       into S: Object.assign(S, armPhases(b)); stateForHeading reads S.bearings) arms whose bearings
//       (radians, atan2(dx, dz) pointing out of the junction) are opposite within tol share a phase; a leftover arm
//       gets its own. The crossing over arm i walks with the phase most nearly perpendicular to it.
//   CYCLE (TS cycle, 50 s), SIG_HEX, LIT, HAND, WALK, visorGeo()
import * as THREE from 'three';
import { T, mat, taper, tubeAlong, V3 } from './geom.js';
import { R_CORNER } from './layout.js';
import { luminaire } from './lamps.js';
import { travelSign } from './markings.js';

// Signal plan, seconds. EW = the east-west street's traffic.
const G1 = 20, A1 = 3.5, R1 = 2, G2 = 19, A2 = 3.5, R2 = 2;
export const CYCLE = G1 + A1 + R1 + G2 + A2 + R2;
const WALK_CLEAR = 8;            // flashing don't-walk before the parallel green ends
const TS_TIMING = [{ green: G1, amber: A1, red: R1 }, { green: G2, amber: A2, red: R2 }];

export const LIT = { red: [11, 0.5, 0.16], amber: [10, 4.4, 0.2], green: [0.3, 9, 4.6] };
export const SIG_HEX = { red: 0xff2a14, amber: 0xffa21e, green: 0x2cffa4 };
const HEX = SIG_HEX;
export const HAND = [6, 1.9, 0.1], WALK = [4.6, 4.8, 4.6];
const DIM = 0.016;

let _visor = null;
export function visorGeo() {
  if (_visor) return _visor;
  // 3/4 tunnel visor, open at the bottom, both faces
  const g = new THREE.CylinderGeometry(0.162, 0.168, 0.27, 12, 1, true, Math.PI * 0.27, Math.PI * 1.46).rotateX(Math.PI / 2).translate(0, 0, 0.135);
  const p = g.attributes.position, n = g.attributes.normal, idx = g.index;
  const pos = [], nor = [], ind = [];
  for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); }
  for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(-n.getX(i), -n.getY(i), -n.getZ(i)); }
  for (let i = 0; i < idx.count; i += 3) { ind.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)); ind.push(idx.getX(i) + p.count, idx.getX(i + 2) + p.count, idx.getX(i + 1) + p.count); }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setIndex(ind);
  return (_visor = o);
}

export function signalKit(ctx, o = {}) {
  const { G, B } = ctx, uv = o.uv || ctx.atlas.uv, cat = o.cat || 'signal';
  const LK = o.lights || '@signal_lights', SK = o.signs || '@signs', BK = o.back || '@sign_back', BORDER = o.border === undefined ? '@plate_edge' : o.border;
  const HK = o.hand || 'hand', WK = o.walk || 'walk';
  const VISOR = visorGeo();
  // (buffers are fetched when first drawn into, so a level's mesh order is the order its pieces were made in)
  const black = () => B.get('metal_painted_black'), steel = () => B.get('metal_galvanized'), lights = () => B.get(LK, { uv: true, color: true });
  const kit = { VISOR };

  // one three-light head, facing (fx, fz), centred at (x, y, z)
  kit.head = (S, axis, x, y, z, fx, fz, ho = {}) => {
    const ry = Math.atan2(fx, fz), L = lights();
    const housing = ho.housing ? B.get(ho.housing) : S.terminal ? B.get('metal_painted_yellow') : black();
    const board = ho.board ?? !S.terminal, border = ho.border === undefined ? BORDER : ho.border;
    // three stacked sections with a seam between them, on a narrower spine
    for (let i = -1; i <= 1; i++) housing.addGeo(T.box, mat(x, y + i * 0.37, z, ry, 0.35, 0.356, 0.2));
    housing.addGeo(T.box, mat(x - fx * 0.02, y, z - fz * 0.02, ry, 0.26, 1.12, 0.2));
    if (board) black().addGeo(T.box, mat(x - fx * 0.06, y, z - fz * 0.06, ry, 0.64, 1.42, 0.016));          // backplate
    if (board && border) { const yellow = B.get(border); for (const [ox, oy, w, h] of [[0, 0.696, 0.64, 0.028], [0, -0.696, 0.64, 0.028], [0.306, 0, 0.028, 1.42], [-0.306, 0, 0.028, 1.42]]) {
      const px = x - fx * 0.05 + fz * ox, pz = z - fz * 0.05 - fx * ox;                           // reflective border
      yellow.addGeo(T.box, mat(px, y + oy, pz, ry, w, h, 0.012));
    } }
    ['red', 'amber', 'green'].forEach((lamp, i) => {
      const ly = y + 0.37 - i * 0.37;
      housing.addGeo(VISOR, mat(x + fx * 0.1, ly, z + fz * 0.1, ry));
      const start = L.count;
      L.addGeo(T.discZ, mat(x + fx * 0.104, ly, z + fz * 0.104, ry, 0.14, 0.14, 1), uv.lens);
      S.lenses.push({ start, count: L.count - start, kind: 'veh', axis, lamp });
    });
    // The glare of the lit lamp: a managed light with a very short reach, so it almost never takes
    // a real light slot but always draws its halo, and only toward the traffic it faces.
    if (ho.glow !== false) {
      const glow = G.render.addLight({ cat, type: 'spot', pos: [x + fx * 0.2, y + 0.37, z + fz * 0.2], dir: [fx, -0.12, fz], color: HEX.red, intensity: 34, distance: 2.6, angle: 1.0, penumbra: 1, halo: true, haloSize: 0.95 });
      S.glows.push({ light: glow, axis, y });
    }
  };
  kit.pedHead = (S, axis, x, y, z, fx, fz) => {
    const ry = Math.atan2(fx, fz), bl = black(), L = lights();
    bl.addGeo(T.box, mat(x, y, z, ry, 0.46, 0.46, 0.2));
    bl.addGeo(T.box, mat(x + fx * 0.13, y + 0.235, z + fz * 0.13, ry, 0.5, 0.02, 0.2));       // hood
    bl.addGeo(T.box, mat(x + fx * 0.13, y, z + fz * 0.13 , ry, 0.02, 0.46, 0.2).multiply(new THREE.Matrix4().makeTranslation(12, 0, 0)));
    bl.addGeo(T.box, mat(x + fx * 0.13, y, z + fz * 0.13 , ry, 0.02, 0.46, 0.2).multiply(new THREE.Matrix4().makeTranslation(-12, 0, 0)));
    for (const kind of ['hand', 'walk']) {
      const start = L.count;
      L.addGeo(T.plane, mat(x + fx * 0.104, y, z + fz * 0.104, ry, 0.36, 0.36, 1), uv[kind === 'hand' ? HK : WK]);
      S.lenses.push({ start, count: L.count - start, kind, axis });
    }
  };
  kit.pole = (px, y0, pz, poleH, tall, po = {}) => {
    const st = steel();
    st.addGeo(T.cyl8c, mat(px, y0, pz, 0.4, 0.33, 0.04, 0.33));
    st.addGeo(taper(0.25, 0.2, 0.6, 10, true), mat(px, y0 + 0.04, pz));
    st.addGeo(taper(0.165, tall ? 0.095 : 0.115, poleH - 0.6, 12), mat(px, y0 + 0.6, pz));
    st.addGeo(T.cyl8c, mat(px, y0 + poleH, pz, 0, 0.12, 0.05, 0.12));
    for (let b = 0; b < 4; b++) { const a = b * Math.PI / 2 + 0.4 + Math.PI / 4; st.addGeo(T.cyl8c, mat(px + Math.cos(a) * 0.29, y0 + 0.04, pz + Math.sin(a) * 0.29, 0, 0.022, 0.05, 0.022)); }
    if (po.collide !== false) { const c = po.collide || { y0: y0 - 0.3, y1: y0 + poleH }; G.collision.addCircle({ x: px, z: pz, r: 0.26, y0: c.y0, y1: c.y1, tag: 'pole' }); }
  };
  kit.armY = (y0) => (u) => y0 + 6.0 + 0.5 * (2 * u - u * u);
  kit.mastArm = (px, pz, ax, az, armLen, ya) => {
    const st = steel(), pts = []; for (let i = 0; i <= 4; i++) { const u = i / 4; pts.push(V3(px + ax * armLen * u, ya(u), pz + az * armLen * u)); }
    st.addGeo(tubeAlong(pts, [0.095, 0.048], 8, 14), null);
    st.addGeo(T.box, mat(px + ax * 0.12, ya(0), pz + az * 0.12, Math.atan2(ax, az), 0.26, 0.34, 0.3));  // arm clamp
    st.addGeo(T.sphere, mat(pts[4].x, pts[4].y, pts[4].z, 0, 0.05, 0.05, 0.05));
    return pts;
  };
  kit.blade = (px, pz, y, along, nrm, off, u, bo = {}) => {
    const w = bo.w ?? 0.94, h = bo.h ?? 0.138, signs = B.get(bo.signs || SK, { uv: true });
    const cx = px + along[0] * off, cz = pz + along[1] * off;
    B.get(BK).addGeo(T.box, mat(cx, y, cz, Math.atan2(nrm[0], nrm[1]), w + 0.02, h + 0.022, 0.008));
    for (const sgn of [1, -1]) signs.addGeo(T.plane, mat(cx + nrm[0] * 0.006 * sgn, y, cz + nrm[1] * 0.006 * sgn, Math.atan2(nrm[0] * sgn, nrm[1] * sgn), w, h, 1), u);
    steel().addGeo(T.box, mat(px + along[0] * off * 0.2, y, pz + along[1] * off * 0.2, Math.atan2(nrm[0], nrm[1]), 0.36, 0.05, 0.03));
  };
  kit.pushButton = (px, pz, y0, fx, fz, bo = {}) => {
    const bx = px - fx * 0.19, bz = pz - fz * 0.19, bry = Math.atan2(-fx, -fz);
    steel().addGeo(T.box, mat(bx, y0 + 1.06, bz, bry, 0.11, 0.17, 0.08));
    black().addGeo(T.cyl8c, mat(bx - fx * 0.04, y0 + 1.04, bz - fz * 0.04, bry, 0.026, 0.02, 0.026, Math.PI / 2));
    B.get(bo.signs || SK, { uv: true }).addGeo(T.plane, mat(bx - fx * 0.012, y0 + 1.31, bz - fz * 0.012, bry, 0.15, 0.2, 1), uv[bo.plaque || o.plaque || 'plaque']);
    B.get(BK).addGeo(T.box, mat(bx, y0 + 1.31, bz, bry, 0.155, 0.205, 0.012));
  };
  return kit;
}

// ---- phases ---------------------------------------------------------------------------------------------
export function armPhases(bearings, tol = 35 * Math.PI / 180) {
  const n = bearings.length, phaseOf = new Array(n).fill(-1), phases = [];
  const diff = (a, b) => { let d = Math.abs(a - b) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d; };
  for (let i = 0; i < n; i++) {
    if (phaseOf[i] >= 0) continue;
    let best = -1, bd = tol;
    for (let j = i + 1; j < n; j++) if (phaseOf[j] < 0) { const d = Math.abs(Math.PI - diff(bearings[i], bearings[j])); if (d <= bd) { bd = d; best = j; } }
    phaseOf[i] = phases.length; const ph = [i];
    if (best >= 0) { phaseOf[best] = phases.length; ph.push(best); }
    phases.push(ph);
  }
  // the crossing over arm i: walk with the phase whose arms run most nearly across it (never its own)
  const walkPhase = bearings.map((b, i) => {
    let best = phases.length > 1 ? (phaseOf[i] + 1) % phases.length : 0, bs = -1;
    phases.forEach((ph, k) => { if (k === phaseOf[i]) return; const s = ph.reduce((a, j) => a + Math.abs(Math.sin(bearings[j] - b)), 0) / ph.length; if (s > bs) { bs = s; best = k; } });
    return best;
  });
  return { phases, phaseOf, walkPhase, bearings: bearings.slice() };
}

export function makeSignalPlan(ctx, o = {}) {
  const signals = o.signals || ctx.signals, tint = o.tint || { hand: HAND, walk: WALK }, walkClear = o.walkClear ?? WALK_CLEAR;
  const lensAttr = o.lensAttr || (() => { const mesh = ctx.meshes && ctx.meshes['@signal_lights']; return mesh ? mesh.geometry.attributes.color : null; });
  const R = ['red', 'amber', 'green'];
  for (const S of signals) {
    const n = (S.timing || o.timing || TS_TIMING).length;
    S.ph = new Array(n).fill('red'); S.walk = new Array(n).fill(0);
    if (!S.stateFor) S.stateFor = function (axis) { return axis === 'x' ? this.ph[0] : this.ph[1] ?? 'red'; };
    if (S.phaseOf) {
      S.stateForArm = function (i) { return this.ph[this.phaseOf[i]]; };
      S.walkForArm = function (i) { return this.walk[this.walkPhase[i]]; };
      // traffic heading h approaches along the arm that points back the way it came (bearing h + PI)
      S.stateForHeading = function (h) { let bi = 0, bd = 9; (this.bearings || []).forEach((b, i) => { let d = Math.abs(b - h - Math.PI) % (2 * Math.PI); if (d > Math.PI) d = 2 * Math.PI - d; if (d < bd) { bd = d; bi = i; } }); return this.stateForArm(bi); };
    }
  }
  // fills S.ph / S.walk for time t into the cycle; returns S
  const stateAt = (S, t) => {
    const T_ = S.timing || o.timing || TS_TIMING, ph = S.ph, walk = S.walk;
    for (let k = 0; k < ph.length; k++) { ph[k] = 'red'; walk[k] = 0; }
    for (let k = 0; k < T_.length; k++) {
      const p = T_[k];
      if (t < p.green) { ph[k] = 'green'; walk[k] = t < p.green - walkClear ? 1 : 2; break; }
      if (t < p.green + p.amber) { ph[k] = 'amber'; break; }
      if (t < p.green + p.amber + p.red) break;
      t -= p.green + p.amber + p.red;
    }
    return S;
  };
  const cycleOf = (S) => (S.timing || o.timing || TS_TIMING).reduce((a, p) => a + p.green + p.amber + p.red, 0);
  const vehState = (S, axis) => (typeof axis === 'number' ? S.ph[axis] : S[axis]);
  const walkState = (S, axis) => (typeof axis === 'number' ? S.walk[axis] : axis === 'ew' ? S.walkEW : S.walkNS);
  let time = o.time0 ?? 31, colorAttr = null, flash = false;
  const apply = (S) => {
    const arr = colorAttr.array;
    for (const l of S.lenses) {
      let c, k = 1;
      if (l.kind === 'veh') { c = LIT[l.lamp]; k = vehState(S, l.axis) === l.lamp ? 1 : DIM; }
      else {
        const w = walkState(S, l.axis);
        if (l.kind === 'walk') { c = tint.walk; k = w === 1 ? 1 : 0; } else { c = tint.hand; k = w === 0 ? 1 : (w === 2 && flash ? 1 : 0); }
      }
      for (let i = l.start; i < l.start + l.count; i++) { arr[i * 4] = c[0] * k; arr[i * 4 + 1] = c[1] * k; arr[i * 4 + 2] = c[2] * k; }
    }
    for (const m of S.masts || []) m.light.color.setHex(HEX[vehState(S, m.axis)]);
    for (const g of S.glows || []) {
      const st = vehState(S, g.axis);
      g.light.color.setHex(HEX[st]);
      g.light.pos.y = g.y + (st === 'red' ? 0.37 : st === 'amber' ? 0 : -0.37);
    }
  };
  const update = (dt) => {
    time += dt;
    if (!colorAttr) { colorAttr = lensAttr(); if (!colorAttr) return; }
    flash = (time % 1) < 0.5;
    let dirty = false;
    for (const S of signals) {
      const t = (time + S.offset) % (S.cycle ??= cycleOf(S));
      stateAt(S, t);
      S.t = t; S.ew = S.ph[0]; S.ns = S.ph[1] ?? 'red'; S.walkEW = S.walk[0]; S.walkNS = S.walk[1] ?? 0;
      let key = 0, fl = false;
      for (let k = 0; k < S.ph.length; k++) { key = key * 9 + R.indexOf(S.ph[k]) * 3 + S.walk[k]; if (S.walk[k] === 2) fl = true; }
      key = key * 2 + (flash && fl ? 1 : 0);
      if (key !== S.key) { S.key = key; apply(S); dirty = true; }
    }
    if (dirty) colorAttr.needsUpdate = true;
  };
  if (ctx.updaters) ctx.updaters.push(update);
  return { update, stateAt, apply, cycleOf };
}

export function buildSignals(ctx) {
  const { G, B, L } = ctx, level = G.level, H = level.curbH, uv = ctx.atlas.uv;
  const steel = B.get('metal_galvanized'), black = B.get('metal_painted_black'), yellow = B.get('@plate_edge'), alu = B.get('@sign_back');
  const signs = B.get('@signs'), lights = B.get('@signal_lights');
  const rs = ctx.rng.fork('signals');
  const poles = [];
  const byInter = new Map();
  for (const it of level.intersections) {
    const S = {
      id: it.id, terminal: it.terminal, turnPlates: [], x: it.x, z: it.z, halfX: it.halfX, halfZ: it.halfZ, ew: 'red', ns: 'green', walkEW: 0, walkNS: 0,
      offset: 0, masts: [], lenses: [], glows: [], poles: [], key: -1,
      // state for traffic travelling along an axis: 'x' (east-west) or 'z' (north-south)
      stateFor(axis) { return axis === 'x' ? this.ew : this.ns; },
    };
    // a rough green wave along Meridian, half a cycle out of step between neighbours elsewhere
    S.offset = ((it.x / 100) * 7 + (it.z / 80) * 11 + 200) % CYCLE;
    byInter.set(it.id, S); ctx.signals.push(S);
  }

  const kit = signalKit(ctx), head = kit.head, pedHead = kit.pedHead;
  void yellow; void lights;

  for (const c of L.corners) {
    const it = c.inter, S = byInter.get(it.id), { sx, sz } = c;
    const k = (R_CORNER - 0.78) * Math.SQRT1_2;
    const px = c.c[0] + (c.o[0] + c.d[0]) * k, pz = c.c[1] + (c.o[1] + c.d[1]) * k;
    const xStreet = c.streetA.axis === 'x' ? c.streetA : c.streetB, zStreet = c.streetA.axis === 'z' ? c.streetA : c.streetB;
    const ew = sx * sz > 0;                              // this mast serves the east-west street's traffic
    const arm = ew ? [0, -sz] : [-sx, 0], face = ew ? [-sx, 0] : [0, -sz];
    const served = ew ? xStreet : zStreet, cross = ew ? zStreet : xStreet;
    // the lanes whose traffic faces this mast (none, on the leaving side of a one-way street: then it is a plain pole)
    const lanes = served.lanes.filter((o) => travelSign(served, o, level) === (ew ? sx : sz));
    const hasArm = lanes.length > 0 && !(S.terminal && px>S.x && pz>S.z);
    const dists = (hasArm ? lanes : []).map((o) => (ew ? Math.abs(pz - (it.z + o)) : Math.abs(px - (it.x + o)))).sort((a, b) => a - b);
    const armLen = hasArm ? dists[dists.length - 1] + 0.55 : 1;
    const tall = ew;                                    // these two corners also carry a luminaire
    const poleH = tall ? 8.9 : 6.75, y0 = H;
    const axis = ew ? 'ew' : 'ns';

    // pole
    kit.pole(px, y0, pz, poleH, tall, { collide: { y0: 0, y1: poleH } });
    poles.push({ x: px, z: pz });
    S.poles.push({ x: px, z: pz, axis });

    // flyers and tape ghosts at hand height, pressed round the pole
    for (let f = 0, nf = rs.int(1, 3); f < nf; f++) {
      const a = rs() * Math.PI * 2, kind = rs.chance(0.3) ? 'ghost' : 'flyer' + rs.int(0, 3);
      const w = kind === 'ghost' ? 0.2 : 0.2, h = kind === 'ghost' ? 0.12 : 0.26, fy = y0 + rs.range(1.25, 1.85), u = uv[kind];
      // three facets following the curve of the pole (radius about 0.15 at this height)
      const R = 0.164, half = w / 2 / R, tilt = rs.range(-0.12, 0.12);
      let prev = null;
      for (let s = 0; s <= 3; s++) {
        const t = a - half + 2 * half * s / 3, cx = Math.sin(t), cz = Math.cos(t), sk = (s / 3 - 0.5) * w * tilt;
        const uu = u[0] + (u[2] - u[0]) * s / 3;
        const lo = signs.v(px + cx * R, fy - h / 2 + sk, pz + cz * R, cx, 0, cz, uu, u[1]), hi = signs.v(px + cx * R, fy + h / 2 + sk, pz + cz * R, cx, 0, cz, uu, u[3]);
        if (prev) signs.quad(prev[0], lo, hi, prev[1]);
        prev = [lo, hi];
      }
    }

    // mast arm, rising gently toward its tip
    const ya = kit.armY(y0);
    if (hasArm) kit.mastArm(px, pz, arm[0], arm[1], armLen, ya);

    // The paired near-side heads and regulatory plate above 42nd, suspended from the northeast mast.
    if (S.terminal && px>S.x && pz<S.z) {
      const hx=S.x+8.1, hz=S.z-4.8, hy=6.25;
      steel.addGeo(tubeAlong([V3(px,y0+6.1,pz),V3((px+hx)/2,6.65,(pz+hz)/2),V3(hx,6.94,hz)], [.09,.06], 6, 10),null);
      steel.addGeo(T.box,mat(hx,6.66,hz,0,.09,.57,.09));
      head(S,'ew',hx+.12,hy,hz,1,0);
      head(S,'ns',hx,hy,hz+.16,0,1);
      S.turnPlates.push({x:hx+.36,y:7.08,z:hz-.57,fx:1,fz:0});
    }
    if (S.terminal && px<S.x && pz>S.z) {
      const hx=S.x-4.7, hz=S.z+4.6, hy=5.05;
      steel.addGeo(tubeAlong([V3(px,y0+3.2,pz),V3((px+hx)/2,5.1,(pz+hz)/2),V3(hx,5.65,hz)], [.085,.05],6,10),null);
      head(S,'ew',hx,hy,hz,1,0);
      S.turnPlates.push({x:hx+.10,y:hy+.20,z:hz+1.0,fx:1,fz:0});
    }
    // heads over the lanes
    let lightPos = null;
    for (const dist of (S.terminal ? dists.filter((_, i) => i === dists.length-1 || (dists.length === 4 && i === 1)) : dists)) {
      const u = dist / armLen, ax = px + arm[0] * dist, az = pz + arm[1] * dist, ay = ya(u);
      const hx = ax + face[0] * 0.3, hz = az + face[1] * 0.3, hy = ay - 0.12;
      steel.addGeo(T.box, mat(ax + face[0] * 0.14, ay, az + face[1] * 0.14, Math.atan2(face[0], face[1]), 0.07, 0.6, 0.2));
      head(S, axis, hx, hy, hz, face[0], face[1]);
      if (S.terminal && ew && dist === dists[dists.length-1]) {
        S.turnPlates.push({ x: hx-arm[0]*.85, y: hy+.31, z: hz-arm[1]*.85, fx:face[0], fz:face[1] });
      }
      lightPos = [hx + face[0] * 1.3, hy - 0.5, hz + face[1] * 1.3];
    }
    // post-mounted head
    if (lanes.length) {
      head(S, axis, px + face[0] * 0.36, y0 + 3.55, pz + face[1] * 0.36, face[0], face[1]);
      steel.addGeo(T.box, mat(px + face[0] * 0.2, y0 + 3.55, pz + face[1] * 0.2, Math.atan2(face[0], face[1]), 0.07, 0.5, 0.26));
    }

    // pedestrian heads: one facing each crossing that lands on this corner
    for (const [fx, fz, pax] of [[0, -sz, 'ns'], [-sx, 0, 'ew']]) {
      const sameAsHead = fx === face[0] && fz === face[1];
      const y = y0 + (sameAsHead ? 2.5 : 2.72);
      pedHead(S, pax, px + fx * 0.36, y, pz + fz * 0.36, fx, fz);
      steel.addGeo(T.box, mat(px + fx * 0.2, y, pz + fz * 0.2, Math.atan2(fx, fz), 0.06, 0.3, 0.24));
      // push button and plaque on the side facing the waiting pedestrian
      kit.pushButton(px, pz, y0, fx, fz);
    }

    // overhead street-name panel on the arm: the street being crossed
    if (hasArm) {
      const dist = Math.min(2.25, dists[0] - 1.6), u = dist / armLen, ay = ya(u) - 0.36;
      const cx = px + arm[0] * dist + face[0] * 0.13, cz = pz + arm[1] * dist + face[1] * 0.13, ry = Math.atan2(face[0], face[1]);
      alu.addGeo(T.box, mat(cx, ay, cz, ry, 2.06, 0.34, 0.02));
      signs.addGeo(T.plane, mat(cx + face[0] * 0.012, ay, cz + face[1] * 0.012, ry, 2.0, 0.293, 1), uv['name_' + cross.id]);
      for (const o of [-0.7, 0.7]) steel.addGeo(T.box, mat(px + arm[0] * (dist + o), ay + 0.22, pz + arm[1] * (dist + o), ry, 0.04, 0.34, 0.14));
    }
    // blades on the pole, each parallel to the street it names, readable from both sides
    for (const [st, by] of [[xStreet, 4.35], [zStreet, 4.6]]) {
      const along = st.axis === 'x' ? [1, 0] : [0, 1], nrm = st.axis === 'x' ? [0, 1] : [1, 0];
      kit.blade(px, pz, y0 + by, along, nrm, 0.62 * (st.axis === 'x' ? sx : sz), uv['name_' + st.id]);
    }
    // regulation sign on the mast
    if (ew && hasArm) {
      const ry = Math.atan2(face[0], face[1]), dist = dists[dists.length - 1] - 1.35, u = dist / armLen;
      const cx = px + arm[0] * dist + face[0] * 0.12, cz = pz + arm[1] * dist + face[1] * 0.12, cy = ya(u) - 0.42;
      alu.addGeo(T.box, mat(cx, cy, cz, ry, 0.47, 0.6, 0.012));
      signs.addGeo(T.plane, mat(cx + face[0] * 0.008, cy, cz + face[1] * 0.008, ry, 0.46, 0.575, 1), uv.sign_noturn);
    }

    if (tall) { const dl = Math.SQRT1_2; luminaire(ctx, px, pz, y0 + poleH - 0.75, -sx * dl, -sz * dl, 2.4); }

    // the coloured wash the lit lamps throw on the road and the arm
    if (lightPos) { const light = G.render.addLight({ cat: 'signal', type: 'point', pos: lightPos, color: HEX.red, intensity: 20, distance: 15 }); S.masts.push({ light, axis }); }

    // controller cabinet: one per intersection, beside the north-south street
    // (left out: a plain untextured box that read as a grey slab on the pavement; the props module stands a finished,
    // labelled controller cabinet at the corners: props/furniture.js F.cabinet)
    if (false && sx > 0 && sz < 0) {
      const cx = c.q[0] + sx * 0.6, cz = c.q[1] + sz * (R_CORNER + 4.6);
      const cab = B.get('aluminium');
      B.get('curb').addGeo(T.box, mat(cx, H + 0.05, cz, 0, 0.8, 0.1, 0.62));
      cab.addGeo(T.box, mat(cx, H + 0.1 + 0.68, cz, 0, 0.7, 1.36, 0.5));
      cab.addGeo(T.box, mat(cx, H + 1.48, cz, 0, 0.76, 0.04, 0.56));
      cab.addGeo(T.box, mat(cx + sx * 0.255, H + 0.8, cz, 0, 0.012, 1.2, 0.42));               // door panel
      black.addGeo(T.box, mat(cx + sx * 0.265, H + 0.85, cz + 0.15, 0, 0.02, 0.12, 0.03));      // handle
      G.collision.addCircle({ x: cx, z: cz, r: 0.42, y0: 0, y1: 1.7, tag: 'prop' });
    }
  }

  // ---- timing: the shared plan, two phases (east-west, north-south) ----------------------------------------
  makeSignalPlan(ctx);
  return { poles };
}
