// Brisbane road paint and wear (2-FURN), Australian practice, drawn on the draped road with the shared paint kit
// (world/street/markings.js paintStrip with a height function) into the per-cell buffers of furniture.js.
//   buildMarkingsAU(ctx): white lane lines (3 m dashes on a 12 m cycle between lanes going the same way), the centre
//     line (broken on two-way streets wide enough for one, a continuous double barrier line on arterials and on the
//     last 25 m of every signalised approach), edge lines 0.35 m in from the kerb on the arterials where no parking
//     lane takes the kerb, kerbside parking lines with T-marks in the CBD, stop lines (solid,
//     0.3 m) at signals and STOP signs, broken give-way lines, signal crossings as two parallel lines, zebra
//     crossings as bars, turn arrows on multi-lane signalised approaches (drive side LEFT: the left lane turns left),
//     KEEP CLEAR across arterials at side streets near a queue, BUS lettering and red surfacing on the busways, painted
//     medians (hatching between barrier lines) on the approaches of the wide two-way arterials.
//     Publishes ctx.stopLines.
//   buildWearAU(ctx): what traffic leaves on top of the street shader's own wheel tracks, gutter silt and cracks:
//     rubber and polish in the junction boxes, braking smears and oil on the approaches, trench reinstatements with
//     their tar seals, crack sealing, gum on the CBD footpaths, leaves in the gutters under the street trees.
import { paintStrip, vnoise } from '../street/markings.js';
import { blob } from '../street/wear.js';

const PI = Math.PI;
const W = 'paint_white', YEL = 'paint_yellow', RED = 'paint_red';
const hash1 = (n) => { let h = (Math.floor(n * 997) * 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };

// ---- stroke letters for road text, unit box (x right, y forward/up the road) ----------------------------------------
const P_ = [[0, 0], [0, 1], [0.8, 1], [1, 0.88], [1, 0.62], [0.8, 0.5], [0, 0.5]];
const FONT = {
  A: [[[0, 0], [0.5, 1], [1, 0]], [[0.22, 0.42], [0.78, 0.42]]],
  B: [P_, [[0.8, 0.5], [1, 0.38], [1, 0.12], [0.8, 0], [0, 0]]],
  C: [[[1, 0.15], [0.8, 0], [0.2, 0], [0, 0.2], [0, 0.8], [0.2, 1], [0.8, 1], [1, 0.85]]],
  E: [[[1, 0], [0, 0], [0, 1], [1, 1]], [[0, 0.5], [0.75, 0.5]]],
  K: [[[0, 0], [0, 1]], [[1, 1], [0, 0.42]], [[0.3, 0.6], [1, 0]]],
  L: [[[0, 1], [0, 0], [1, 0]]],
  N: [[[0, 0], [0, 1], [1, 0], [1, 1]]],
  O: [[[0.2, 0], [0.8, 0], [1, 0.2], [1, 0.8], [0.8, 1], [0.2, 1], [0, 0.8], [0, 0.2], [0.2, 0]]],
  P: [P_],
  R: [P_, [[0.45, 0.5], [1, 0]]],
  S: [[[1, 0.85], [0.8, 1], [0.2, 1], [0, 0.85], [0, 0.62], [0.2, 0.5], [0.8, 0.5], [1, 0.38], [1, 0.15], [0.8, 0], [0.2, 0], [0, 0.15]]],
  T: [[[0, 1], [1, 1]], [[0.5, 1], [0.5, 0]]],
  U: [[[0, 1], [0, 0.15], [0.2, 0], [0.8, 0], [1, 0.15], [1, 1]]],
  Y: [[[0, 1], [0.5, 0.5], [1, 1]], [[0.5, 0.5], [0.5, 0]]],
};

export function buildMarkingsAU(ctx) {
  const { SD, L, B } = ctx;
  const yP = (x, z) => SD.surfY(x, z, 'road') + 0.006;
  const strip = (key, ax, az, bx, bz, w, wear = 0.06) => { B.at((ax + bx) / 2, (az + bz) / 2); paintStrip(B.get(key), ax, az, bx, bz, w, wear, 0.9, yP); };
  const onRoad = (x, z) => L.maskAt(x, z) === 1;
  // crossings' bands and junction boxes stay clear of lane lines
  const inBand = (x, z, pad) => SD.crossingsNear(x, z, 25).some((c) => {
    if (c.kind === 'unmarked') return false;
    const dx = c.bx - c.ax, dz = c.bz - c.az, l2 = dx * dx + dz * dz || 1, t = ((x - c.ax) * dx + (z - c.az) * dz) / l2;
    if (t < -0.1 || t > 1.1) return false;
    return Math.hypot(x - c.ax - dx * t, z - c.az - dz * t) < c.width / 2 + pad;
  });
  const clearAt = (x, z) => onRoad(x, z) && !SD.junctionAt(x, z, 0.5) && !inBand(x, z, 1.2);
  // near a signalised approach: the last 25 m before a stop line (continuous lines, arrows)
  const approach = new Map();     // ri -> [[x, z]] stop points of signalised arms on this road
  for (const J of SD.junctions) if (J.control === 'signals') for (const A of J.arms) if (A.stop) for (const p of A.parts || []) { const l = approach.get(p.ri) || []; l.push([A.stop.x, A.stop.z]); approach.set(p.ri, l); }
  const nearApproach = (ri, x, z, d = 25) => (approach.get(ri) || []).some(([sx, sz]) => Math.hypot(sx - x, sz - z) < d);

  // a line along road ri at `off` m left of its centre line: pattern null = continuous, else [on, cycle]
  const line = (ri, off, key, w, pattern, keep = () => true) => {
    const p = L.roads[ri].pts; let s = 0, open = null;
    const close = () => { if (open && Math.hypot(open[2] - open[0], open[3] - open[1]) > 0.4) strip(key, open[0], open[1], open[2], open[3], w); open = null; };
    for (let k = 0; k + 1 < p.length; k++) {
      const [ax, az] = p[k], [bx, bz] = p[k + 1], len = Math.hypot(bx - ax, bz - az); if (len < 0.05) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len, lx = uz, lz = -ux;
      close();
      const step = 0.75;
      for (let t = 0; t < len; t += step) {
        const t1 = Math.min(len, t + step), sm = s + (t + t1) / 2;
        const x0 = ax + ux * t + lx * off, z0 = az + uz * t + lz * off, x1 = ax + ux * t1 + lx * off, z1 = az + uz * t1 + lz * off;
        const on = (!pattern || sm % pattern[1] < pattern[0]) && clearAt((x0 + x1) / 2, (z0 + z1) / 2) && keep((x0 + x1) / 2, (z0 + z1) / 2);
        if (!on) { close(); continue; }
        if (!open) open = [x0, z0, x1, z1]; else { open[2] = x1; open[3] = z1; }
        if (Math.hypot(open[2] - open[0], open[3] - open[1]) > 7) { close(); }
      }
      close(); s += len;
    }
  };

  // ---- lane lines, centre lines, parking lines -----------------------------------------------------------------------
  SD.roads.forEach((R, ri) => {
    const r = L.roads[ri]; if (!r || !R.lanes.length || r.width < 5.4 || /^(service|footway|pedestrian|track|path)$/.test(R.cls)) return;
    if (!ctx.inArea(r.pts[0][0], r.pts[0][1]) && !ctx.inArea(r.pts[r.pts.length - 1][0], r.pts[r.pts.length - 1][1]) && !r.pts.some(([x, z]) => ctx.inArea(x, z))) return;
    const lanes = R.lanes, major = /^(motorway|trunk|primary|secondary)/.test(R.cls) || R.cls === 'busway';
    const app = (x, z) => nearApproach(ri, x, z);
    for (let k = 0; k + 1 < lanes.length; k++) {
      const a = lanes[k], b = lanes[k + 1], off = (a.off + b.off) / 2;
      if (a.dir === b.dir) {
        // lane line: 3 m dashes on a 12 m cycle; continuous over the last 25 m of a signalised approach
        line(ri, off, W, 0.1, [3, 12], (x, z) => !app(x, z));
        line(ri, off, W, 0.1, null, app);
      } else if (major || lanes.length >= 4) {
        // double barrier line; on the wide arterials a painted median (two lines a metre apart, hatched) at approaches
        const wide = lanes.length >= 4 && R.laneW >= 3.1;
        for (const d of [-0.11, 0.11]) line(ri, off + d, W, 0.1, null, (x, z) => !(wide && app(x, z)));
        if (wide) { for (const d of [-0.55, 0.55]) line(ri, off + d, W, 0.12, null, app); hatch(ri, off, app); }
      } else if (r.width >= 8.6 || (r.name && /^(tertiary|unclassified)/.test(R.cls) && R.laneW >= 2.9)) {
        // broken centre line, continuous approaching signals (named city streets too: Queen, Adelaide and Wickham were
        // bare at 7.6 m; unnamed and residential streets of that width stay unmarked, as in Brisbane)
        line(ri, off, W, 0.1, [3, 12], (x, z) => !app(x, z));
        line(ri, off, W, 0.1, null, app);
      }
    }
  });
  // edge lines: a continuous line 0.35 m in from the kerb on the arterials, where no parking lane takes the kerb
  SD.roads.forEach((R, ri) => {
    const r = L.roads[ri]; if (!r || !R.lanes.length || !/^(trunk|primary|secondary)(_link)?$|^busway$/.test(R.cls) || r.width < 6) return;
    if (!r.pts.some(([x, z]) => ctx.inArea(x, z))) return;
    if (!R.parkL) line(ri, r.width / 2 - 0.35, W, 0.1, null);
    if (!R.parkR) line(ri, -(r.width / 2 - 0.35), W, 0.1, null);
  });
  // painted median hatching: diagonal bars every 3 m between the two median lines
  function hatch(ri, off, keep) {
    const p = L.roads[ri].pts; let s = 0;
    for (let k = 0; k + 1 < p.length; k++) {
      const [ax, az] = p[k], [bx, bz] = p[k + 1], len = Math.hypot(bx - ax, bz - az); if (len < 0.05) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len, lx = uz, lz = -ux;
      for (let t = (3 - (s % 3)) % 3; t < len; t += 3) {
        const cx = ax + ux * t + lx * off, cz = az + uz * t + lz * off;
        if (!keep(cx, cz) || !clearAt(cx, cz)) continue;
        strip(W, cx - lx * 0.45 - ux * 0.5, cz - lz * 0.45 - uz * 0.5, cx + lx * 0.45 + ux * 0.5, cz + lz * 0.45 + uz * 0.5, 0.18);
      }
      s += len;
    }
  }
  // kerbside parking: the line along the bays, T-marks between them in the CBD
  for (const P of SD.parking) {
    const run = SD.runs[P.run]; if (!run) continue;
    const a = run.at(P.s0, 0); if (!ctx.inArea(a.x, a.z) && !ctx.inArea(run.at(P.s1, 0).x, run.at(P.s1, 0).z)) continue;
    for (let s = P.s0; s < P.s1 - 0.5; s += 6) {
      const s1 = Math.min(P.s1, s + 6), p = run.at(s, -P.w), q = run.at(s1, -P.w);
      if (!onRoad(p.x, p.z) || !onRoad(q.x, q.z)) continue;
      strip(W, p.x, p.z, q.x, q.z, 0.08);
      if (run.district === 'cbd' && s > P.s0 + 1) { const k = run.at(s, -P.w + 0.45); strip(W, p.x, p.z, k.x, k.z, 0.08); }
    }
  }

  // ---- stop lines, give-way lines ----------------------------------------------------------------------------------
  for (const J of SD.junctions) {
    if (!ctx.inArea(J.x, J.z)) continue;
    J.arms.forEach((A, ai) => {
      const st = A.stop; if (!st) return;
      const kind = J.roundabout ? 'give_way' : A.control || (J.control === 'signals' ? 'signals' : '');
      if (!kind) return;
      ctx.stopLines.push({ x: st.x, z: st.z, heading: st.heading, ax: st.ax, az: st.az, bx: st.bx, bz: st.bz, junction: J.id, arm: ai, kind });
      if (kind === 'give_way') dashed(st.ax, st.az, st.bx, st.bz, 0.3, 0.6, 0.6);
      else strip(W, st.ax, st.az, st.bx, st.bz, 0.3, 0.04);
      if (J.control === 'signals' && A.lanesIn >= 2) arrows(J, A, st);
    });
  }
  function dashed(ax, az, bx, bz, w, on, gap) {
    const l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l;
    for (let t = 0.1; t < l - 0.1; t += on + gap) { const t1 = Math.min(l - 0.1, t + on); strip(W, ax + ux * t, az + uz * t, ax + ux * t1, az + uz * t1, w); }
  }
  // turn arrows 6 m behind the stop line, one per inbound lane: left lane left-and-straight, right lane right (with
  // straight on two lanes), straight between
  function arrows(J, A, st) {
    const h = st.heading, fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h);
    const ea = (st.ax - st.x) * lx + (st.az - st.z) * lz, kx = ea > 0 ? st.ax : st.bx, kz = ea > 0 ? st.az : st.bz, ox = ea > 0 ? st.bx : st.ax, oz = ea > 0 ? st.bz : st.az;
    const n = A.lanesIn;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, cx = kx + (ox - kx) * t - fx * 8.5, cz = kz + (oz - kz) * t - fz * 8.5;
      if (!onRoad(cx, cz) || !onRoad(cx + fx * 5, cz + fz * 5)) continue;
      const kind = k === 0 ? 'SL' : k === n - 1 ? (n >= 3 ? 'R' : 'SR') : 'S';
      arrow(cx, cz, fx, fz, kind);
      ctx.count('arrow');
    }
  }
  // an AU lane arrow (about 5 m long) at (cx, cz) pointing along (fx, fz); kind: S, L, R, SL, SR
  function arrow(cx, cz, fx, fz, kind) {
    const lx = fz, lz = -fx;     // left of travel
    const P = (u, v) => [cx + lx * u + fx * v, cz + lz * u + fz * v];
    const seg = (u0, v0, u1, v1, w) => { const a = P(u0, v0), b = P(u1, v1); strip(W, a[0], a[1], b[0], b[1], w, 0.1); };
    const head = (u0, v0, du, dv, len, hw) => {
      const m = Math.hypot(du, dv); du /= m; dv /= m; const pu = -dv, pv = du;
      const a = P(u0 + pu * hw, v0 + pv * hw), b = P(u0 - pu * hw, v0 - pv * hw), c = P(u0 + du * len, v0 + dv * len);
      B.at(cx, cz); const buf = B.get(W); const y = (q) => SD.surfY(q[0], q[1], 'road') + 0.007;
      buf.tri(buf.v(a[0], y(a), a[1]), buf.v(b[0], y(b), b[1]), buf.v(c[0], y(c), c[1]));
    };
    if (kind.includes('S')) { seg(0, 0, 0, 3.7, 0.16); head(0, 3.6, 0, 1, 1.5, 0.4); }
    for (const sd of ['L', 'R']) {
      if (!kind.includes(sd)) continue;
      const side = sd === 'L' ? 1 : -1, b0 = kind.includes('S') ? 0.9 : 0;
      if (!kind.includes('S')) seg(-side * 0.25, 0, -side * 0.25, 2.6, 0.16);
      const u0 = kind.includes('S') ? 0 : -side * 0.25;
      seg(u0, b0 + 1.7, side * 0.3, b0 + 2.7, 0.16); seg(side * 0.3, b0 + 2.7, side * 0.75, b0 + 2.95, 0.16);
      head(side * 0.7, b0 + 2.93, side, 0.3, 1.0, 0.36);
    }
  }

  // ---- mid-block signal crossings: a stop line ahead of the band on each approach --------------------------------
  for (const c of SD.crossings) {
    if (c.kind !== 'signal' || c.ri < 0 || !ctx.inArea(c.x, c.z)) continue;
    const S = ctx.crossingWalk.get(c.id)?.S; if (!S || S.junction >= 0) continue;     // (a junction's own stop lines are drawn above)
    const R = SD.roads[c.ri]; if (!R || !R.lanes.length) continue;
    const lf = SD.laneFrame(c.ri, c.x, c.z), h = lf.heading, fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h);
    // the centre-line foot at the crossing
    const ox = c.x - lx * lf.s, oz = c.z - lz * lf.s;
    for (const d of [1, -1]) {
      const ls = R.lanes.filter((l) => l.dir === d); if (!ls.length) continue;
      const lo = Math.min(...ls.map((l) => l.off - l.w / 2)), hi = Math.max(...ls.map((l) => l.off + l.w / 2)), back = -(c.width / 2 + 2.2) * d;
      const ax = ox + fx * back + lx * lo, az = oz + fz * back + lz * lo, bx = ox + fx * back + lx * hi, bz = oz + fz * back + lz * hi;
      if (!onRoad((ax + bx) / 2, (az + bz) / 2)) continue;
      strip(W, ax, az, bx, bz, 0.3, 0.04);
      ctx.stopLines.push({ x: (ax + bx) / 2, z: (az + bz) / 2, heading: d > 0 ? h : h + PI, ax, az, bx, bz, junction: -1, crossing: c.id, kind: 'signals' });
    }
  }

  // ---- crossings: two parallel lines at signals and marked crossings, bars at zebras -------------------------------
  for (const c of SD.crossings) {
    if (c.kind === 'unmarked' || !ctx.inArea(c.x, c.z)) continue;
    const dx = c.bx - c.ax, dz = c.bz - c.az, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, px = -uz, pz = ux, hw = (c.width || 3) / 2;
    if (c.kind === 'zebra') {
      // bars 0.6 m wide on a 1.2 m pitch, running along the road, the band's width long
      for (let t = 0.5; t < l - 0.4; t += 1.2) {
        const x = c.ax + ux * (t + 0.3), z = c.az + uz * (t + 0.3);
        if (!onRoad(x, z)) continue;
        strip(W, x - px * hw, z - pz * hw, x + px * hw, z + pz * hw, 0.6, 0.08);
      }
      ctx.count('zebra');
    } else {
      for (const sd of [-1, 1]) {
        const ox = px * hw * sd, oz = pz * hw * sd;
        // trim to the carriageway: walk in from each end until on the road
        let t0 = 0, t1 = l;
        while (t0 < l && !onRoad(c.ax + ux * t0 + ox, c.az + uz * t0 + oz)) t0 += 0.2;
        while (t1 > t0 && !onRoad(c.ax + ux * t1 + ox, c.az + uz * t1 + oz)) t1 -= 0.2;
        if (t1 - t0 < 1) continue;
        strip(W, c.ax + ux * t0 + ox, c.az + uz * t0 + oz, c.ax + ux * t1 + ox, c.az + uz * t1 + oz, 0.2, 0.05);
      }
      ctx.count('crossing_lines');
    }
  }

  // ---- road text -----------------------------------------------------------------------------------------------------
  // letters 0.9 m wide and 2.5 m long (stretched for a driver's eye), read from (x, z) facing heading h; lines go up the road
  // (letters narrow to fit the lane: road lettering is tall and thin anyway)
  const text = (rows, x, z, h, key = W, Hm = 2.5, Wm = 0.9, laneW = 3.3) => {
    const fx = Math.sin(h), fz = Math.cos(h), rx = -Math.cos(h), rz = Math.sin(h), GAP = 0.16;
    rows.forEach((str, row) => {
      const w = Math.min(Wm, (laneW - 0.5 - (str.length - 1) * GAP) / str.length), total = str.length * w + (str.length - 1) * GAP;
      [...str].forEach((ch, i) => {
        const g = FONT[ch]; if (!g) return;
        const Wm = w, u0 = -total / 2 + i * (w + GAP), v0 = row * (Hm + 1.2);
        for (const pl of g) for (let k = 0; k + 1 < pl.length; k++) {
          const a = pl[k], b = pl[k + 1];
          const ax = x + rx * (u0 + a[0] * Wm) + fx * (v0 + a[1] * Hm), az = z + rz * (u0 + a[0] * Wm) + fz * (v0 + a[1] * Hm);
          const bx = x + rx * (u0 + b[0] * Wm) + fx * (v0 + b[1] * Hm), bz = z + rz * (u0 + b[0] * Wm) + fz * (v0 + b[1] * Hm);
          strip(key, ax, az, bx, bz, Math.min(0.15, w * 0.2), 0.08);     // (thinner strokes on narrow letters, so they stay open)
        }
      });
    });
  };
  // KEEP CLEAR: across an arterial at a side street within 90 m of the signals the queue backs up from
  for (const J of SD.junctions) {
    if (J.control === 'signals' || J.roundabout || J.arms.length < 3 || !ctx.inArea(J.x, J.z)) continue;
    const big = J.arms.filter((A) => /^(trunk|primary|secondary)/.test(A.cls));
    if (big.length < 2 || big.length === J.arms.length) continue;
    const sig = SD.junctions.find((K) => K !== J && K.control === 'signals' && Math.hypot(K.x - J.x, K.z - J.z) < 90);
    if (!sig) continue;
    // the traffic heading toward the signals: along the big arm pointing at them
    const toward = big.reduce((b, A) => { const d = Math.sin(A.bearing) * (sig.x - J.x) + Math.cos(A.bearing) * (sig.z - J.z); return d > b.d ? { A, d } : b; }, { A: null, d: -Infinity }).A;
    // (a one-way arm whose traffic runs into J comes from the signals: nothing queues across J that way. Taking it
    // anyway laid KEEP CLEAR on Gregory Tce reading for wrong-way traffic)
    if (!toward || toward.oneway === 'in') continue;
    // across the lanes going that way (the left half of a two-way road: drive side left), centred on them
    const h = toward.bearing, lx = Math.cos(h), lz = -Math.sin(h), half = Math.max(3.3, (toward.width || 7) / (toward.oneway ? 1 : 2) - 0.4);
    const off = toward.oneway ? 0 : half / 2 + 0.2, x = J.x + lx * off - Math.sin(h) * 3.2, z = J.z + lz * off - Math.cos(h) * 3.2;
    if (!onRoad(x, z)) continue;
    text(['KEEP', 'CLEAR'], x, z, h, W, 2.5, 0.9, half);
    ctx.count('keep_clear');
  }
  // busways: BUS ONLY every ~150 m, read along the traffic; red surfacing at the junction mouths
  SD.roads.forEach((R, ri) => {
    if (R.cls !== 'busway') return;
    const r = L.roads[ri], p = r.pts; let acc = 40;
    for (let k = 0; k + 1 < p.length; k++) {
      const [ax, az] = p[k], [bx, bz] = p[k + 1], len = Math.hypot(bx - ax, bz - az); if (len < 0.05) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len, lx = uz, lz = -ux;
      while (acc < len) {
        const x = ax + ux * acc, z = az + uz * acc; acc += 150;
        if (!ctx.inArea(x, z) || SD.junctionAt(x, z, 12)) continue;
        for (const ln of R.lanes) {
          const h = Math.atan2(ux * ln.dir, uz * ln.dir), qx = x + lx * ln.off, qz = z + lz * ln.off;
          if (onRoad(qx, qz) && onRoad(qx + Math.sin(h) * 7, qz + Math.cos(h) * 7)) text(['BUS', 'ONLY'], qx - Math.sin(h) * 3, qz - Math.cos(h) * 3, h, W, 2.2, 0.8, ln.w);
        }
        ctx.count('bus_text');
      }
      acc -= len;
    }
    // red surface over the last 18 m into each junction it meets
    for (const end of [0, p.length - 1]) {
      const J = SD.junctionAt(p[end][0], p[end][1], 6); if (!J) continue;
      const nb = end === 0 ? p[1] : p[p.length - 2], dx = nb[0] - p[end][0], dz = nb[1] - p[end][1], l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
      const s0 = J.r + 0.5;
      const ax = p[end][0] + ux * s0, az = p[end][1] + uz * s0, bx = p[end][0] + ux * Math.min(l, s0 + 18), bz = p[end][1] + uz * Math.min(l, s0 + 18);
      if (ctx.inArea(ax, az) && onRoad(ax, az) && onRoad(bx, bz)) strip(RED, ax, az, bx, bz, Math.max(2.8, r.width - 0.8), 0.02);
    }
  });
  void YEL;
}

// ===================================================================================================================
// Wear: what traffic leaves on the street beyond what the street shader draws itself.
export function buildWearAU(ctx) {
  const { SD, L, B } = ctx;
  const r = ctx.rng.fork('wear');
  const yR = (x, z) => SD.surfY(x, z, 'road') + 0.0035, yW = (x, z) => SD.surfY(x, z, 'walk') + 0.003;
  const onRoad = (x, z) => L.maskAt(x, z) === 1;
  const wear = (x, z) => B.at(x, z).get('@wear');
  // a strip along a polyline whose alpha fades per point: a(i) 0..1
  const fade = (buf, pts, wf, af, rgb, yf) => {
    let prev = null;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)];
      let dx = q[0] - o[0], dz = q[1] - o[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const w = wf(i) / 2, ax = p[0] - dz * w, az = p[1] + dx * w, bx = p[0] + dz * w, bz = p[1] - dx * w;
      buf.col = [rgb[0], rgb[1], rgb[2], af(i)];
      const a = buf.v(ax, yf(ax, az), az), b = buf.v(bx, yf(bx, bz), bz);
      if (prev) buf.quad(prev[0], a, b, prev[1]);
      prev = [a, b];
    }
  };
  // ---- junction boxes: polished, rubbered asphalt; braking smears and oil on the approaches ----------------------
  for (const J of SD.junctions) {
    if (!ctx.inArea(J.x, J.z) || J.arms.length < 3 || J.control === 'none' && J.r < 6) continue;
    const big = J.control === 'signals';
    for (let i = 0; i < (big ? 3 : 1); i++) {
      const a = r() * PI * 2, d = J.r * 0.3 * r(), x = J.x + Math.sin(a) * d, z = J.z + Math.cos(a) * d;
      blob(wear(x, z), x, z, J.r * r.range(0.55, 0.8), J.r * r.range(0.4, 0.65), r() * PI, [0.015, 0.015, 0.016], big ? 0.2 : 0.13, yR, J.id * 3.1 + i);
    }
    for (const A of J.arms) {
      const st = A.stop; if (!st || !A.lanesIn) continue;
      const h = st.heading, fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h);
      const ea = (st.ax - st.x) * lx + (st.az - st.z) * lz, kx = ea > 0 ? st.ax : st.bx, kz = ea > 0 ? st.az : st.bz, ox = ea > 0 ? st.bx : st.ax, oz = ea > 0 ? st.bz : st.az;
      for (let k = 0; k < A.lanesIn; k++) {
        const t = (k + 0.5) / A.lanesIn, cx = kx + (ox - kx) * t, cz = kz + (oz - kz) * t;
        // the two wheel tracks, darkest at the line, fading back over the braking distance
        for (const w of [-0.8, 0.8]) {
          const pts = []; for (let s = 0.4; s <= (big ? 26 : 14); s += 1.3) { const x = cx - fx * s + lx * w, z = cz - fz * s + lz * w; if (!onRoad(x, z)) break; pts.push([x, z]); }
          if (pts.length > 2) { const n = pts.length; fade(wear(pts[0][0], pts[0][1]), pts, () => 0.42, (i) => (big ? 0.28 : 0.18) * Math.pow(1 - i / (n - 1), 1.4), [0.012, 0.012, 0.013], yR); }
        }
        // oil where the cars stand: a drip patch in the lane middle, a car length or two behind the line
        for (let q = 0; q < (big ? 3 : 1); q++) {
          const s = 1.6 + q * 5.6 + r.range(-0.6, 0.6), x = cx - fx * s + lx * r.range(-0.3, 0.3), z = cz - fz * s + lz * r.range(-0.3, 0.3);
          if (onRoad(x, z)) blob(wear(x, z), x, z, r.range(0.25, 0.55), r.range(0.2, 0.4), h + r.range(-0.4, 0.4), [0.01, 0.009, 0.008], r.range(0.25, 0.45), yR, x * 0.37 + z);
        }
      }
    }
  }
  // ---- trench reinstatements and crack sealing along the roads ---------------------------------------------------------
  const tarRibbon = (pts, w) => { const buf = B.at(pts[0][0], pts[0][1]).get('@tar'); let prev = null; for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)]; let dx = q[0] - o[0], dz = q[1] - o[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const ax = p[0] - dz * w / 2, az = p[1] + dx * w / 2, bx = p[0] + dz * w / 2, bz = p[1] - dx * w / 2;
    const a = buf.v(ax, yR(ax, az) + 0.0005, az), b = buf.v(bx, yR(bx, bz) + 0.0005, bz); if (prev) buf.quad(prev[0], a, b, prev[1]); prev = [a, b]; } };
  SD.roads.forEach((R, ri) => {
    const rd = L.roads[ri]; if (!R.lanes.length || rd.width < 5) return;
    const p = rd.pts, busy = /^(trunk|primary|secondary|tertiary)/.test(R.cls) || R.district === 'cbd';
    let acc = r.range(10, 60);
    for (let k = 0; k + 1 < p.length; k++) {
      const [ax, az] = p[k], [bx, bz] = p[k + 1], len = Math.hypot(bx - ax, bz - az); if (len < 0.05) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len, lx = uz, lz = -ux;
      while (acc < len) {
        const x = ax + ux * acc, z = az + uz * acc; acc += busy ? r.range(45, 110) : r.range(80, 180);
        if (!ctx.inArea(x, z) || !onRoad(x, z) || SD.junctionAt(x, z, 3)) continue;
        const kind = r();
        if (kind < 0.45) {
          // a trench across one or two lanes: a dark rectangle with sealed edges
          const lane = R.lanes[r.int(0, R.lanes.length - 1)], span = lane.w * (r.chance(0.4) ? 2 : 1) - 0.2, o = lane.off, dep = r.range(0.7, 1.6);
          const cx = x + lx * o, cz = z + lz * o, c0 = [cx - lx * span / 2, cz - lz * span / 2], c1 = [cx + lx * span / 2, cz + lz * span / 2];
          if (!onRoad(...c0) || !onRoad(...c1)) continue;
          const buf = wear(cx, cz); buf.col = [0.045, 0.045, 0.05, 0.75];
          const q = [[c0[0] - ux * dep / 2, c0[1] - uz * dep / 2], [c1[0] - ux * dep / 2, c1[1] - uz * dep / 2], [c1[0] + ux * dep / 2, c1[1] + uz * dep / 2], [c0[0] + ux * dep / 2, c0[1] + uz * dep / 2]];
          const id = q.map(([qx, qz]) => buf.v(qx, yR(qx, qz) + 0.0003, qz)); buf.quad(id[0], id[1], id[2], id[3]);
          tarRibbon([...q, q[0]], 0.05);
        } else if (kind < 0.8) {
          // a sealed crack wandering along the lane
          const o = R.lanes[r.int(0, R.lanes.length - 1)].off + r.range(-0.8, 0.8), n = r.int(5, 14), pts = [];
          for (let i = 0; i < n; i++) { const t = i * 0.7, w = (vnoise(x * 0.3 + i * 0.5, z * 0.3) - 0.5) * 0.9; const qx = x + ux * t + lx * (o + w), qz = z + uz * t + lz * (o + w); if (!onRoad(qx, qz)) break; pts.push([qx, qz]); }
          if (pts.length > 2) tarRibbon(pts, 0.035);
        } else {
          // a utility cut patch: a lighter, fresher square
          const o = R.lanes[r.int(0, R.lanes.length - 1)].off + r.range(-0.6, 0.6), s = r.range(0.6, 1.3), cx = x + lx * o, cz = z + lz * o;
          const buf = wear(cx, cz); buf.col = [0.11, 0.105, 0.1, 0.55];
          const q = [[-s, -s], [s, -s], [s, s], [-s, s]].map(([a, b]) => [cx + lx * a + ux * b, cz + lz * a + uz * b]);
          if (!q.every(([qx, qz]) => onRoad(qx, qz))) continue;
          const id = q.map(([qx, qz]) => buf.v(qx, yR(qx, qz) + 0.0003, qz)); buf.quad(id[0], id[1], id[2], id[3]);
          tarRibbon([...q, q[0]], 0.04);
        }
        ctx.count('road_wear');
      }
      acc -= len;
    }
  });
  // ---- gum and stains on the CBD footpaths --------------------------------------------------------------------------
  for (const run of SD.runs) {
    if (run.district !== 'cbd' || run.ri < 0 || (run.walkW || 0) < 2) continue;
    for (let s = r.range(0, 3); s < run.len; s += r.range(1.4, 5)) {
      const p = run.at(s, r.range(0.4, run.walkW - 0.3)); if (!ctx.inArea(p.x, p.z) || !ctx.onWalk(p.x, p.z)) continue;
      const buf = B.at(p.x, p.z).get('@wear');
      if (r.chance(0.08)) { blob(buf, p.x, p.z, r.range(0.15, 0.5), r.range(0.12, 0.35), r() * 3, [0.025, 0.02, 0.016], r.range(0.15, 0.32), yW, s + run.id); continue; }
      // gum: a flat grey dot
      const rr = r.range(0.012, 0.028), y = yW(p.x, p.z) + 0.0005; buf.col = [0.16, 0.155, 0.15, r.range(0.55, 0.85)];
      const c = buf.v(p.x, y, p.z), ring = []; for (let k = 0; k < 6; k++) { const a = k / 6 * PI * 2; ring.push(buf.v(p.x + Math.cos(a) * rr, y, p.z + Math.sin(a) * rr)); }
      for (let k = 0; k < 6; k++) buf.tri(c, ring[k], ring[(k + 1) % 6]);
    }
  }
  // ---- leaves: in the gutter under the street trees, round the tree pits, matted at the drains -----------------------
  const leaf = (x, z, y) => {
    const k = r.int(0, 15), u0 = (k % 4) / 4, v0 = 1 - (Math.floor(k / 4) + 1) / 4, a = r() * 6.28, sz = r.range(0.035, 0.065);
    B.at(x, z).get('@leaves').rectO(x, z, Math.cos(a), Math.sin(a), sz, sz, y, [u0, v0, u0 + 0.25, v0 + 0.25]);
  };
  for (const t of L.map.trees) {
    const [tx, tz] = t; if (!ctx.inArea(tx, tz)) continue;
    const h = SD.nearestRun(tx, tz, 7); if (!h) continue;
    for (let i = 0, n = r.int(10, 30); i < n; i++) {
      const s = h.s + r.range(-4, 4), d = Math.pow(r(), 1.8) * 0.6 + 0.04, p = h.run.at(s, -d);
      if (onRoad(p.x, p.z)) leaf(p.x, p.z, yR(p.x, p.z) + 0.002);
    }
    if (ctx.onWalk(tx, tz)) for (let i = 0, n = r.int(5, 12); i < n; i++) { const a = r() * 6.28, d = r.range(0.3, 1.8), x = tx + Math.cos(a) * d, z = tz + Math.sin(a) * d; if (ctx.onWalk(x, z)) leaf(x, z, yW(x, z) + 0.016); }
  }
  for (const d of ctx.drains) for (let i = 0, n = r.int(4, 12); i < n; i++) {
    const a = r() * 6.28, q = Math.pow(r(), 1.5) * 0.9, x = d.x + Math.cos(a) * q * 1.3, z = d.z + Math.sin(a) * q * 1.3;
    if (onRoad(x, z)) leaf(x, z, yR(x, z) + 0.004);
  }
}
