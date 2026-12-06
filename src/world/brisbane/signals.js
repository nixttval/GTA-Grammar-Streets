// Brisbane traffic signals (2-FURN): every signalised junction and mid-block signal crossing of the street data
// (streetdata.js), built with the shared signal kit (world/street/signals.js signalKit / makeSignalPlan), Queensland
// style: lanterns on posts at the corners (the primary on the near left of each approach, as traffic drives on the
// LEFT, a secondary on the far right, a tertiary on the far left of the wider approaches), outreach mast arms over the
// lanes of multi-lane approaches with a street light on top, black target boards with a yellow border, two-aspect
// pedestrian lanterns (red standing man over green walking man), audio-tactile push buttons, green name blades.
//
// buildSignalsAU(ctx) (called by furniture.js inside lightState.with('signal')) pushes one signal record per site to
// ctx.signals (see furniture.js for the shape) and registers the plan's update in ctx.updaters. Each phase is a set of
// arms released together (the street data's J.phases, opposite arms together); a junction or crossing with fewer than
// two vehicle phases gets a pedestrian-only phase, so no walk ever shows with the traffic it crosses.
import { T, mat } from '../street/geom.js';
import { luminaire, LAMP_COLOR_LED } from '../street/lamps.js';
import { makeSignalPlan } from '../street/signals.js';
import { AU_PED_TINT } from '../street/atlas_au.js';

const PI = Math.PI, TAU = PI * 2;
const angDiff = (a, b) => { let d = Math.abs(a - b) % TAU; return d > PI ? TAU - d : d; };
const VEH = { green: 22, amber: 4, red: 2 }, PED = { green: 13, amber: 0, red: 2 };

// phases from the junction's own grouping; arms it left out join the phase they oppose, else get their own; a
// pedestrian-only phase when fewer than two phases carry traffic in
function planPhases(J) {
  const n = J.arms.length, bearings = J.arms.map((a) => a.bearing);
  const phases = (J.phases && J.phases.length ? J.phases : []).map((p) => p.filter((i) => i >= 0 && i < n));
  const phaseOf = new Array(n).fill(-1);
  phases.forEach((p, k) => p.forEach((i) => { if (phaseOf[i] < 0) phaseOf[i] = k; }));
  for (let i = 0; i < n; i++) {
    if (phaseOf[i] >= 0) continue;
    let best = -1, bd = 35 * PI / 180;
    phases.forEach((p, k) => p.forEach((j) => { const d = Math.abs(PI - angDiff(bearings[i], bearings[j])); if (d < bd) { bd = d; best = k; } }));
    if (best < 0) { best = phases.length; phases.push([]); }
    phases[best].push(i); phaseOf[i] = best;
  }
  const live = phases.filter((p) => p.some((i) => J.arms[i].lanesIn > 0)).length;
  let ped = -1;
  if (live < 2) { ped = phases.length; phases.push([]); }
  // the crossing over arm i walks with the phase whose traffic runs most nearly along it (never its own)
  const walkPhase = bearings.map((b, i) => {
    if (ped >= 0) return ped;
    let best = (phaseOf[i] + 1) % phases.length, bs = -1;
    phases.forEach((p, k) => { if (k === phaseOf[i] || !p.length) return; const s = p.reduce((a, j) => a + Math.abs(Math.sin(bearings[j] - b)), 0) / p.length; if (s > bs) { bs = s; best = k; } });
    return best;
  });
  const timing = phases.map((p, k) => (k === ped ? PED : VEH));
  return { phases, phaseOf, walkPhase, bearings, timing, ped };
}

export function buildSignalsAU(ctx) {
  const { SD, B, kit, au, G } = ctx;
  const steel = () => B.get('metal_galvanized'), black = () => B.get('metal_painted_black');
  const lights = () => B.get('@au_lights');
  const cab = { n: 0 };

  // two-aspect pedestrian lantern, facing (fx, fz): red standing man over green walking man, each under a hood
  const pedHead = (S, axis, x, y, z, fx, fz) => {
    const ry = Math.atan2(fx, fz), bl = black(), Lb = lights();
    bl.addGeo(T.box, mat(x, y, z, ry, 0.36, 0.74, 0.2));
    for (const [kind, dy] of [['hand', 0.18], ['walk', -0.18]]) {
      bl.addGeo(T.box, mat(x + fx * 0.16, y + dy + 0.165, z + fz * 0.16, ry, 0.36, 0.014, 0.13, 0.12));
      for (const s of [-1, 1]) bl.addGeo(T.box, mat(x + fx * 0.16 + fz * s * 0.172, y + dy + 0.02, z + fz * 0.16 - fx * s * 0.172, ry, 0.012, 0.3, 0.13));
      const start = Lb.count;
      Lb.addGeo(T.plane, mat(x + fx * 0.102, y + dy, z + fz * 0.102, ry, 0.27, 0.27, 1), au.uv[kind === 'hand' ? 'au_stand' : 'au_walk']);
      S.lenses.push({ start, count: Lb.count - start, kind, axis });
    }
  };
  // a pole at (x, z): post (4.1 m), mast pole (6.9 m) or a joint-use pole with a street light (9.6 m)
  const makePole = (S, x, z, o = {}) => ({ S, x, z, y: SD.baseY(x, z, 0.3, 'walk') - 0.02, heads: [], peds: [], masts: [], blades: o.blades || [], corner: o.corner ?? -1, extra: !!o.extra });
  const sites = [];

  // signal crossings that belong to a signalised junction without being any arm's band (the second carriageway of a
  // divided road, a slip lane): they walk with that junction's plan
  const armBand = new Set(); for (const J of SD.junctions) for (const A of J.arms) if (A.crossing) armBand.add(A.crossing.id);
  const extra = new Map();
  for (const c of SD.crossings) {
    if (c.kind !== 'signal' || armBand.has(c.id)) continue;
    let J = c.junction >= 0 && SD.junctions[c.junction].control === 'signals' ? SD.junctions[c.junction] : null;
    if (!J) { let bd = Infinity; for (const K of SD.junctions) { if (K.control !== 'signals') continue; const d = Math.hypot(K.x - c.x, K.z - c.z); if (d < K.r + 15 && d < bd) { bd = d; J = K; } } }
    if (J) (extra.get(J.id) || extra.set(J.id, []).get(J.id)).push(c);
  }

  // ---- junctions --------------------------------------------------------------------------------------------------
  for (const J of SD.junctions) {
    if (J.control !== 'signals' || !ctx.inArea(J.x, J.z)) continue;
    const P = planPhases(J), cyc = P.timing.reduce((a, t) => a + t.green + t.amber + t.red, 0);
    const S = {
      id: 'J' + J.id, junction: J.id, x: J.x, z: J.z, y: J.y, r: J.r, halfX: J.r, halfZ: J.r, arms: J.arms, ...P,
      offset: ((J.x / 90) * 7 + (J.z / 70) * 11 + 500) % cyc, lenses: [], glows: [], masts: [], poles: [], key: -1,
    };
    ctx.signals.push(S);
    const poles = [];
    for (const ci of J.corners) {
      const c = SD.corners[ci]; if (!c) continue;
      let px = 0, pz = 0, ok = false;
      for (const k of [0.75, 0.55, 1.05, 1.4]) { px = c.x + c.bisector[0] * k; pz = c.z + c.bisector[1] * k; if (ctx.onWalk(px, pz)) { ok = true; break; } }
      if (!ok || poles.some((p) => Math.hypot(p.x - px, p.z - pz) < 2.5)) continue;
      const blades = [c.armA, c.armB].map((i) => J.arms[i]).filter((A, i, arr) => A && A.name && arr.findIndex((q) => q && q.name === A.name) === i);
      poles.push(makePole(S, px, pz, { corner: ci, blades }));
    }
    // an approach with no corner post on its near left (no corner mapped there, or no footpath at it) gets a post of
    // its own beside the stop line's kerb end, so every approach has its primary lantern
    const nearLeftOf = (st) => {
      const h = st.heading, fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h);
      return poles.map((p) => ({ p, fwd: (p.x - st.x) * fx + (p.z - st.z) * fz, lat: (p.x - st.x) * lx + (p.z - st.z) * lz }))
        .filter((r) => r.lat > 0.3 && r.fwd > -9 && r.fwd < J.r + 3).sort((a, b) => Math.abs(a.fwd) - Math.abs(b.fwd))[0];
    };
    for (const A of J.arms) {
      if (!A.stop || !A.lanesIn || nearLeftOf(A.stop)) continue;
      const st = A.stop, h = st.heading, fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h);
      const ea = (st.ax - st.x) * lx + (st.az - st.z) * lz, ex = ea > 0 ? st.ax : st.bx, ez = ea > 0 ? st.az : st.bz;
      const hr = SD.nearestRun(ex - fx * 0.8, ez - fz * 0.8, 6);
      const n0 = poles.length;
      if (hr) for (const ds of [0, -1.2, 1.2, -2.4]) { const q = hr.run.at(hr.s + ds, 0.6); if (ctx.onWalk(q.x, q.z) && !poles.some((p) => Math.hypot(p.x - q.x, p.z - q.z) < 2)) { poles.push(makePole(S, q.x, q.z, { blades: [] })); break; } }
      // no footpath there (the map's edge, a road with none mapped): on the verge just off the carriageway
      if (poles.length === n0) for (const k of [1.0, 1.6, 2.4]) {
        const x = ex + lx * k - fx * 0.6, z = ez + lz * k - fz * 0.6, m = ctx.L.maskAt(x, z);
        if (m !== 1 && !ctx.inBuilding(x, z)) { const P = makePole(S, x, z, { blades: [] }); P.y = SD.baseY(x, z, 0.3, ['ground', 'road', 'walk', 'path', 'ballast'][m]) - 0.02; poles.push(P); break; }
      }
    }
    if (!poles.length) { ctx.signals.pop(); ctx.count('signal_junction_unbuilt'); continue; }
    S.armHeads = J.arms.map(() => 0);
    // vehicle lanterns, per approach
    J.arms.forEach((A, ai) => {
      if (!A.stop || !A.lanesIn) return;
      const st = A.stop, h = st.heading, fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h), ph = P.phaseOf[ai];
      const rel = poles.map((p) => ({ p, fwd: (p.x - st.x) * fx + (p.z - st.z) * fz, lat: (p.x - st.x) * lx + (p.z - st.z) * lz }));
      const nearLeft = nearLeftOf(st) && rel.find((r) => r.p === nearLeftOf(st).p);
      const farRight = rel.filter((r) => r.lat < -0.3 && r.fwd > 2.5 && r !== nearLeft).sort((a, b) => (b.fwd - 0.3 * Math.abs(b.lat)) - (a.fwd - 0.3 * Math.abs(a.lat)))[0];
      const farLeft = A.lanesIn >= 2 ? rel.filter((r) => r.lat > 0.3 && r.fwd > 4 && r !== nearLeft && r !== farRight).sort((a, b) => b.fwd - a.fwd)[0] : null;
      if (nearLeft) nearLeft.p.heads.push({ ph, fx: -fx, fz: -fz, primary: true, arm: ai });
      if (farRight) farRight.p.heads.push({ ph, fx: -fx, fz: -fz, arm: ai });
      if (farLeft) farLeft.p.heads.push({ ph, fx: -fx, fz: -fz, arm: ai });
      // an outreach mast over the approach lanes, from the near-left pole, on two or more lanes in
      if (nearLeft && A.lanesIn >= 2) {
        const ea = (st.ax - st.x) * lx + (st.az - st.z) * lz, kx = ea > 0 ? st.ax : st.bx, kz = ea > 0 ? st.az : st.bz, ox = ea > 0 ? st.bx : st.ax, oz = ea > 0 ? st.bz : st.az;
        const dl = Math.hypot(ox - kx, oz - kz) || 1, dx = (ox - kx) / dl, dz = (oz - kz) / dl, p = nearLeft.p;
        const lanes = [];
        for (let k = 0; k < A.lanesIn; k++) { const t = (k + 0.5) / A.lanesIn, qx = kx + (ox - kx) * t, qz = kz + (oz - kz) * t; lanes.push((qx - p.x) * dx + (qz - p.z) * dz); }
        const far = Math.max(...lanes);
        // the street being crossed, for the name plate on the arm: the named arm most nearly across this one
        const cross = J.arms.filter((B) => B.name && B.name !== A.name).sort((a, b) => Math.abs(Math.cos(a.bearing - A.bearing)) - Math.abs(Math.cos(b.bearing - A.bearing)))[0];
        if (far > 2.6) p.masts.push({ ph, arm: ai, dx, dz, fx: -fx, fz: -fz, len: Math.min(13, far + 0.7), at: lanes.filter((d) => d > 1.8).slice(-2), cross: cross ? cross.name : null });
      }
    });
    // pedestrian lanterns and buttons at both ends of the signal crossing over each arm
    J.arms.forEach((A, ai) => {
      const c = A.crossing; if (!c || c.kind !== 'signal') return;
      addCrossingPeds(ctx, S, poles, c, P.walkPhase[ai], makePole);
    });
    // its other signal crossings: walk with the phase of the arm whose road they cross
    for (const c of extra.get(J.id) || []) {
      let ai = 0, bd = 9; J.arms.forEach((A, i) => { const d = Math.abs(Math.sin(A.bearing - c.heading)); if (d < bd) { bd = d; ai = i; } });
      addCrossingPeds(ctx, S, poles, c, P.walkPhase[ai], makePole);
    }
    sites.push({ S, poles, J });
  }

  // ---- mid-block signal crossings -----------------------------------------------------------------------------------
  // (and a signal crossing at a junction that is not itself signalised, e.g. pedestrian lights across one arm of a T)
  for (const c of SD.crossings) {
    if (c.kind !== 'signal' || ctx.crossingWalk.has(c.id) || c.ri < 0 || !ctx.inArea(c.x, c.z)) continue;
    const h = c.heading, bearings = [h, h + PI];
    const S = {
      id: 'X' + c.id, junction: -1, crossing: c.id, x: c.x, z: c.z, y: c.y, r: Math.max(4, (c.width || 3) + 2), halfX: 4, halfZ: 4,
      arms: [], bearings, phases: [[0, 1], []], phaseOf: [0, 0], walkPhase: [1, 1], timing: [VEH, PED], ped: 1,
      offset: ((c.x / 90) * 7 + (c.z / 70) * 11 + 500) % 43, lenses: [], glows: [], masts: [], poles: [], key: -1,
    };
    ctx.signals.push(S);
    const poles = [];
    const dx = c.bx - c.ax, dz = c.bz - c.az, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
    for (const [ex, ez, sg] of [[c.ax, c.az, -1], [c.bx, c.bz, 1]]) {
      // beside the crossing on the footpath, offset along the kerb out of the walkers' line
      const hr = SD.nearestRun(ex + ux * sg * 0.7, ez + uz * sg * 0.7, 4); if (!hr) continue;
      let p = null;
      for (const ds of [2.2, -2.2, 3.2, -3.2]) { const q = hr.run.at(hr.s + ds, 0.6); if (ctx.onWalk(q.x, q.z) && ctx.taken.free(q.x, q.z, 0.2, 0.4)) { p = q; break; } }
      if (!p) continue;
      const P = makePole(S, p.x, p.z, { blades: [] });
      // a lantern each way along the road on every post
      P.heads.push({ ph: 0, fx: Math.sin(h), fz: Math.cos(h), primary: sg < 0 }, { ph: 0, fx: -Math.sin(h), fz: -Math.cos(h), primary: sg > 0 });
      poles.push(P);
    }
    if (!poles.length) { ctx.signals.pop(); continue; }
    addCrossingPeds(ctx, S, poles, c, 1, makePole);
    sites.push({ S, poles, J: null });
  }

  // ---- geometry -------------------------------------------------------------------------------------------------------
  for (const { S, poles, J } of sites) {
    for (const p of poles) {
      B.at(p.x, p.z, true);
      const y0 = p.y, mast = p.masts[0], long = mast && mast.len > 6.5;
      const poleH = long ? 9.6 : mast ? 6.9 : p.extra ? 3.4 : 4.1;
      kit.pole(p.x, y0, p.z, poleH, !!mast, { collide: { y0: y0 - 0.3, y1: y0 + poleH } });
      ctx.taken.add(p.x, p.z, 0.3, { tag: 'signal' });
      S.poles.push({ x: p.x, z: p.z, y: y0, h: poleH });
      ctx.poles.push({ x: p.x, z: p.z, r: 0.26, run: -1, s: 0, side: '', kind: 'signal' });
      // lanterns on the post: one per direction, spread round the pole when two face the same way
      const used = [];
      for (const hd of p.heads) {
        const same = used.filter((u) => Math.abs(u.fx * hd.fz - u.fz * hd.fx) < 0.5 && u.fx * hd.fx + u.fz * hd.fz > 0).length;
        if (same >= 2) continue;
        used.push(hd);
        const sx = -hd.fz, sz = hd.fx, side = same ? 0.46 : 0, hy = y0 + 2.75 + (same ? 0 : 0);
        const hx = p.x + hd.fx * 0.3 + sx * side, hz = p.z + hd.fz * 0.3 + sz * side;
        steel().addGeo(T.box, mat(p.x + hd.fx * 0.15 + sx * side * 0.5, hy + 0.2, p.z + hd.fz * 0.15 + sz * side * 0.5, Math.atan2(hd.fx, hd.fz), 0.07 + side, 0.08, 0.26));
        steel().addGeo(T.box, mat(p.x + hd.fx * 0.15 + sx * side * 0.5, hy - 0.3, p.z + hd.fz * 0.15 + sz * side * 0.5, Math.atan2(hd.fx, hd.fz), 0.07 + side, 0.08, 0.26));
        kit.head(S, hd.ph, hx, hy, hz, hd.fx, hd.fz, { glow: !!hd.primary });
        if (S.armHeads && hd.arm >= 0) S.armHeads[hd.arm]++;
      }
      // outreach mast: lanterns hung over the lanes, a name plate of the street ahead near the pole
      for (const m of p.masts.slice(0, 1)) {
        const ya = (u) => y0 + 6.35 + 0.45 * (2 * u - u * u);
        kit.mastArm(p.x, p.z, m.dx, m.dz, m.len, ya);
        for (const d of m.at) {
          const u = d / m.len, ax = p.x + m.dx * d, az = p.z + m.dz * d, ay = ya(u);
          steel().addGeo(T.box, mat(ax, ay - 0.22, az, Math.atan2(m.fx, m.fz), 0.06, 0.44, 0.06));
          kit.head(S, m.ph, ax + m.fx * 0.06, ay - 0.98, az + m.fz * 0.06, m.fx, m.fz, { glow: true });
          if (S.armHeads && m.arm >= 0) S.armHeads[m.arm]++;
        }
        // overhead name plate of the cross street, near the pole, facing the traffic
        if (m.cross && m.len > 4.2) {
          const d = Math.min(2.4, m.at.length ? m.at[0] - 1.3 : 2.2), u = d / m.len, ay = ya(u) - 0.42, r = au.name(m.cross), ry = Math.atan2(m.fx, m.fz);
          const cx = p.x + m.dx * d + m.fx * 0.1, cz = p.z + m.dz * d + m.fz * 0.1;
          B.get('@sign_back').addGeo(T.box, mat(cx, ay, cz, ry, 2.12, 0.42, 0.02));
          B.get('@au_names' + r.page, { uv: true }).addGeo(T.plane, mat(cx + m.fx * 0.012, ay, cz + m.fz * 0.012, ry, 2.06, 0.386, 1), r.uv);
          for (const o of [-0.7, 0.7]) steel().addGeo(T.box, mat(p.x + m.dx * (d + o), ay + 0.28, p.z + m.dz * (d + o), ry, 0.04, 0.3, 0.12));
        }
        if (long) luminaire(ctx, p.x, p.z, y0 + poleH - 0.75, m.dx, m.dz, 2.2, 0.75, { head: 'flat', color: LAMP_COLOR_LED, cat: 'street', intensity: 600, distance: 34, haloSize: 1.5 });
      }
      // pedestrian lanterns and push buttons
      for (const q of p.peds) {
        const busy = p.heads.some((hd) => hd.fx * q.fx + hd.fz * q.fz > 0.7);
        const y = y0 + (busy ? 1.95 : 2.35), sx = -q.fz, sz = q.fx, side = busy ? 0.42 : 0;
        steel().addGeo(T.box, mat(p.x + q.fx * 0.14 + sx * side * 0.5, y, p.z + q.fz * 0.14 + sz * side * 0.5, Math.atan2(q.fx, q.fz), 0.06 + side, 0.3, 0.2));
        pedHead(S, q.axis, p.x + q.fx * 0.32 + sx * side, y, p.z + q.fz * 0.32 + sz * side, q.fx, q.fz);
        kit.pushButton(p.x, p.z, y0, q.fx, q.fz, { plaque: 'au_button', signs: '@au_signs' });
      }
      // name blades: the two streets of the corner, at the top of the post (under the arm on a mast pole)
      const by = y0 + (mast ? 4.7 : poleH - 0.18);
      p.blades.slice(0, 2).forEach((A, i) => {
        const r = au.name(A.name), along = [Math.sin(A.bearing), Math.cos(A.bearing)], nrm = [along[1], -along[0]];
        kit.blade(p.x, p.z, by - i * 0.21, along, nrm, 0.5, r.uv, { signs: '@au_names' + r.page, w: 0.9, h: 0.17 });
      });
    }
    // the controller cabinet: at the corner with the widest footpath, a step back from the pole
    if (J && poles.length >= 2) {
      let best = null, bw = 0;
      for (const p of poles) { const c = SD.corners[p.corner]; if (!c) continue; const x = p.x + c.bisector[0] * 1.6, z = p.z + c.bisector[1] * 1.6; if (ctx.onWalk(x, z) && ctx.taken.free(x, z, 0.5, 0.5)) { const w = SD.nearestRun(x, z, 8)?.run.walkW || 0; if (w > bw) { bw = w; best = { x, z, c }; } } }
      if (best && bw >= 2.4) {
        const hd = Math.atan2(-best.c.bisector[0], -best.c.bisector[1]);
        const y = SD.baseY(best.x, best.z, 0.5, 'walk') - 0.02;
        ctx.bake('bne_cabinet', () => ctx.KB.cabinet(), best.x, y, best.z, hd);
        ctx.circle(best.x, best.z, 0.5, y, 1.6); ctx.taken.add(best.x, best.z, 0.5, { tag: 'cabinet' }); cab.n++;
      }
    }
  }
  ctx.count('signal_sites', sites.length); ctx.count('signal_cabinets', cab.n);
  // The lit lamp's glare is a halo only: a junction has 10 to 20 heads within a few metres, and as real (if tiny)
  // lights they outscored the street lamps 30 m off for the light pool's few spot slots, which left the junction
  // dark at night (render/lights.js score()). The plan still recolours and moves them.
  for (const S of ctx.signals) for (const g of S.glows) g.light.haloOnly = true;

  makeSignalPlan(ctx, {
    signals: ctx.signals, tint: AU_PED_TINT, walkClear: 6, time0: 17,
    lensAttr: () => (ctx.lensMesh ? ctx.lensMesh.geometry.attributes.color : null),
  });
  void G;
}

// the pedestrian lanterns of one signal crossing: at each kerb end, on the nearest pole within reach (else a post of
// its own beside the crossing), facing the far kerb; a push button for the walker waiting there
function addCrossingPeds(ctx, S, poles, c, axis, makePole) {
  const { SD } = ctx;
  ctx.crossingWalk.set(c.id, { S, phase: axis });
  const dx = c.bx - c.ax, dz = c.bz - c.az, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
  for (const [ex, ez, sg] of [[c.ax, c.az, -1], [c.bx, c.bz, 1]]) {
    const fx = -ux * sg, fz = -uz * sg;      // from this end toward the other
    let best = null, bd = 6.5;
    for (const p of poles) { const d = Math.hypot(p.x - ex, p.z - ez); if (d < bd) { bd = d; best = p; } }
    if (!best) {
      const hr = SD.nearestRun(ex + ux * sg * 0.7, ez + uz * sg * 0.7, 4);
      let q = null;
      if (hr) for (const ds of [(c.width || 3) / 2 + 0.6, -(c.width || 3) / 2 - 0.6]) { const a = hr.run.at(hr.s + ds, 0.55); if (ctx.onWalk(a.x, a.z) && ctx.taken.free(a.x, a.z, 0.2, 0.3)) { q = a; break; } }
      // a refuge island or a verge (no footpath kerb there): beside the band, wherever it is off the carriageway
      if (!q) {
        const px = -uz, pz = ux, hw = (c.width || 3) / 2 + 0.5;
        for (const [k, o] of [[0.6, hw], [0.6, -hw], [1.2, hw], [1.2, -hw], [0.4, 0]]) { const x = ex + ux * sg * k + px * o, z = ez + uz * sg * k + pz * o; if (ctx.L.maskAt(x, z) !== 1 && !ctx.inBuilding(x, z) && ctx.taken.free(x, z, 0.2, 0.3)) { q = { x, z }; break; } }
      }
      if (!q) { ctx.count('ped_end_unbuilt'); continue; }
      best = makePole(S, q.x, q.z, { extra: true });
      if (!ctx.onWalk(q.x, q.z)) best.y = SD.baseY(q.x, q.z, 0.3, ['ground', 'road', 'walk', 'path', 'ballast'][ctx.L.maskAt(q.x, q.z)]) - 0.02;
      poles.push(best);
    }
    if (!best.peds.some((q) => q.fx * fx + q.fz * fz > 0.9)) best.peds.push({ axis, fx, fz });
  }
}
