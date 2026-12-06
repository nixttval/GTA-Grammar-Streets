// Brisbane's crowd layout (Phase 2 fix, ahead of Phase 5's junction-graph crowd): level.peds for game/peds.js, laid
// along the footpaths streetdata measured. peds.js walks people along straight lines (axis 'x' or 'z', slanted by k),
// turning at their ends; this level has no street grid, so no line crosses a street and nobody waits at the lights.
//
// Lines: every kerb run's footpath, cut into straight chords (points 2 m apart, at most 0.5 m off the chord) along the
// middle of the footpath; and the CBD's pedestrian streets (Queen St Mall, Albert St, Brunswick St Mall...) as two
// to four parallel lines across their paved width. Each line is sampled every 2 m at its centre and both edges of its
// spread and must be on 'sidewalk' (the 1 m mask) all the way: failing stretches are cut out, what is left under 12 m
// dropped. So nobody walks on a road, a lawn or into a building line.
//
// Density (people per metre of line, before the budget scales it): the Mall and the CBD's pedestrian streets 1/6,
// CBD footpaths within 520 m of its centre and the named terraces (Gregory, Wickham, Petrie...) 1/20, Roma Street
// 1/34, the rest of the CBD 1/70, elsewhere 1/220, motorway paths 1/400. About a quarter walk in twos and threes.
// Standers: at bus stops (most in the CBD and at Roma St, some on the terraces) and at the CBD's shop windows, a tenth
// of the static layout. The static layout is about 340 people over the whole map; 220 more are the pool (makeCrowdPool,
// below), which follows the camera, so a street in view has 3x its line density. 590 in all (crowd.js draws at most
// 640 far ones); ?peds=N thins it evenly as on the other levels, ?peds=0 none.
// Not yet: crossing streets, waiting at the lights, turning corners (walkers turn round at their line's end; lines
// average about 29 m) and moving traffic: Phase 5's junction graph.
//
// makeCrowdLayout(L, SD, places) -> { lines, meta, walkers, groups, standers, pool, count, stats }
import { makeRng } from '../../core/util.js';

const NAMED = /^(Gregory Terrace|Wickham Terrace|Petrie Terrace|Boundary Street|Leichhardt Street|St Pauls Terrace|Edward Street|Upper Roma Street|Caxton Street|Given Terrace|Musgrave Road)$/;

export function makeCrowdLayout(L, SD, places, opts = {}) {
  const r = makeRng('bne-crowd'), target = opts.target ?? 340;
  const on = (x, z) => L.surfaceAt(x, z) === 'sidewalk';
  const cbd = places.cbd, roma = places.romaSt;
  const lines = [], meta = [];
  // a chord [x0, z0] -> [x1, z1] with lateral spread w: the stretches whose centre and both edges are on footpath
  function addChord(x0, z0, x1, z1, w, dens, kind) {
    const len = Math.hypot(x1 - x0, z1 - z0); if (len < 12) return;
    const tx = (x1 - x0) / len, tz = (z1 - z0) / len, nx = -tz, nz = tx, e = w + 0.35, n = Math.floor(len / 2);
    let a = -1;
    const flush = (b) => {   // a valid stretch from sample a to sample b (inclusive), trimmed 1 m each end
      if (a < 0) return; const s0 = a * 2 + 1, s1 = b * 2 - 1; a = -1; if (s1 - s0 < 12) return;
      const ax = x0 + tx * s0, az = z0 + tz * s0, bx = x0 + tx * s1, bz = z0 + tz * s1, X = Math.abs(bx - ax) >= Math.abs(bz - az);
      const line = X ? { axis: 'x', lat: az, k: (bz - az) / (bx - ax), s0: ax, w, min: Math.min(ax, bx), max: Math.max(ax, bx) }
        : { axis: 'z', lat: ax, k: (bx - ax) / (bz - az), s0: az, w, min: Math.min(az, bz), max: Math.max(az, bz) };
      lines.push(line); meta.push({ len: s1 - s0, dens, kind, ax, az, bx, bz });
    };
    for (let i = 0; i <= n; i++) {
      const x = x0 + tx * i * 2, z = z0 + tz * i * 2, ok = on(x, z) && on(x + nx * e, z + nz * e) && on(x - nx * e, z - nz * e);
      if (ok && a < 0) a = i; else if (!ok) flush(i - 1);
    }
    flush(n);
  }
  // a polyline cut into straight chords (at most `dev` metres off), each tested as above
  function addPolyline(P, w, dens, kind, dev = 0.5) {
    let i = 0;
    while (i < P.length - 1) {
      let j = i + 1;
      for (let k = i + 2; k < P.length; k++) {
        const [ax, az] = P[i], [bx, bz] = P[k], l = Math.hypot(bx - ax, bz - az) || 1; let worst = 0;
        for (let m = i + 1; m < k; m++) worst = Math.max(worst, Math.abs((P[m][0] - ax) * (bz - az) - (P[m][1] - az) * (bx - ax)) / l);
        if (worst > dev) break; j = k;
      }
      addChord(P[i][0], P[i][1], P[j][0], P[j][1], w, dens, kind); i = j;
    }
  }
  const densAt = (x, z, name, cls) => {
    const d = L.districtAt(x, z).id;
    if (/motorway|trunk|_link/.test(cls || '')) return 1 / 400;
    if (d === 'cbd' && Math.hypot(x - cbd.x, z - cbd.z) < 520) return 1 / 20;
    if (d === 'roma') return 1 / 34;
    if (NAMED.test(name || '')) return 1 / 20;
    return d === 'cbd' ? 1 / 70 : 1 / 220;
  };
  // ---- footpaths beside the kerbs: the middle of the measured footpath
  for (const run of SD.runs) {
    if (run.ri < 0 || run.len < 16 || !(run.walkW >= 1.8)) continue;
    const inset = run.walkW / 2, w = Math.max(0.15, Math.min(0.9, run.walkW / 2 - 0.9)), P = [];
    for (let s = 2; s <= run.len - 2; s += 2) { const p = run.at(s, inset); if (Number.isFinite(p.x)) P.push([p.x, p.z]); }
    if (P.length < 4) continue;
    const m = P[P.length >> 1];
    addPolyline(P, w, densAt(m[0], m[1], run.name, run.cls), 'kerb');
  }
  // ---- the CBD's pedestrian streets: parallel lines across the paved width (measured each side at the middle)
  for (const p of L.map.paths) {
    if (p.cls !== 'pedestrian' || p.pts.length < 2) continue;
    const m = p.pts[p.pts.length >> 1], d = L.districtAt(m[0], m[1]).id; if (d !== 'cbd' && d !== 'roma') continue;
    let len = 0; for (let k = 1; k < p.pts.length; k++) len += Math.hypot(p.pts[k][0] - p.pts[k - 1][0], p.pts[k][1] - p.pts[k - 1][1]);
    if (len < 16) continue;
    // half widths at the middle segment
    const k0 = Math.max(0, (p.pts.length >> 1) - 1), [ax, az] = p.pts[k0], [bx, bz] = p.pts[k0 + 1], l = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / l, nz = (bx - ax) / l;
    const cx = (ax + bx) / 2, cz = (az + bz) / 2, half = (sg) => { let t = 0; while (t < 20 && on(cx + nx * sg * (t + 0.5), cz + nz * sg * (t + 0.5))) t += 0.5; return t; };
    const hl = half(1), hr = half(-1), W = hl + hr; if (W < 3) continue;
    const nL = W >= 14 ? 4 : W >= 8 ? 3 : 2, w = Math.max(0.2, Math.min(0.9, W / nL / 2 - 0.6));
    for (let q = 0; q < nL; q++) {
      const o = -hr + W * (q + 0.5) / nL;   // across, + toward the left side
      const P = p.pts.map(([x, z], k) => {
        const a = p.pts[Math.max(0, k - 1)], b = p.pts[Math.min(p.pts.length - 1, k + 1)], ll = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [x - (b[1] - a[1]) / ll * o, z + (b[0] - a[0]) / ll * o];
      });
      addPolyline(P, w, 1 / 6, 'mall', 0.7);
    }
  }
  // ---- people: walkers, groups, standers (the static layout), and the pool (makeCrowdPool) round the spawn
  let want = 0; for (const q of meta) want += q.len * q.dens;
  const nStand = Math.round(target * 0.1), scale = (target - nStand) / Math.max(1, want);
  const walkers = [], groups = [];
  lines.forEach((Ln, li) => {
    const q = meta[li], exp = q.len * q.dens * scale, n = Math.floor(exp / 1.32 + r());   // (1.32 people an entry: groups of two and three)
    for (let i = 0; i < n; i++) {
      const s = Ln.min + (Ln.max - Ln.min) * ((i + 0.2 + 0.6 * r()) / n), dir = r() < 0.5 ? 1 : -1, u = r();
      if (u < 0.2) groups.push([li, s, dir, 2]); else if (u < 0.26) groups.push([li, s, dir, 3]); else walkers.push([li, s, dir]);
    }
  });
  // (a group counts its members)
  const nWalk = walkers.length + groups.reduce((a, g) => a + g[3], 0);
  const standers = [];
  // at bus stops: one or two waiting, a step back from the kerb, facing the road (most CBD and Roma St stops)
  for (const b of SD.busStops) {
    const run = SD.runs[b.run]; if (!run) continue;
    const d = L.districtAt(b.x, b.z).id, keen = (d === 'cbd' && Math.hypot(b.x - cbd.x, b.z - cbd.z) < 520) || d === 'roma' ? 0.4 : NAMED.test(run.name || '') ? 0.2 : 0.02;
    if (r() > keen) continue;
    for (let k = 0, m = 1 + (r() < 0.35 ? 1 : 0); k < m; k++) {
      const p = run.at(b.s + (k - 0.5) * 1.2 + (r() - 0.5) * 0.4, 1.3 + r() * 0.9); if (!Number.isFinite(p.x) || !on(p.x, p.z)) continue;
      standers.push([p.x, p.z, p.heading + (r() - 0.5) * 0.8]);
    }
  }
  // at shop windows: the CBD's main fronts, 0.75 m out, facing the glass (now and then two together)
  const shopFronts = [];
  L.map.buildings.forEach((b, bi) => {
    const f = SD.fronts.main(bi); if (!f || (f.kind !== 'street' && f.kind !== 'mall') || f.len < 6) return;
    const mx = (f.ax + f.bx) / 2, mz = (f.az + f.bz) / 2; if (L.districtAt(mx, mz).id !== 'cbd' || Math.hypot(mx - cbd.x, mz - cbd.z) > 520) return;
    shopFronts.push(f);
  });
  while (standers.length < nStand && shopFronts.length) {
    const f = shopFronts.splice(Math.floor(r() * shopFronts.length), 1)[0], t = 0.25 + 0.5 * r();
    const x = f.ax + (f.bx - f.ax) * t + f.nx * 0.75, z = f.az + (f.bz - f.az) * t + f.nz * 0.75;
    if (!on(x, z)) continue;
    standers.push([x, z, f.heading + Math.PI + (r() - 0.5) * 0.5]);
    if (r() < 0.3) { const x2 = x + (f.bx - f.ax) / f.len * 0.7, z2 = z + (f.bz - f.az) / f.len * 0.7; if (on(x2, z2)) standers.push([x2, z2, f.heading + Math.PI + (r() - 0.5) * 0.5]); }
  }
  // the pool: walkers who are moved to the footpaths round the camera (makeCrowdPool); they start round the spawn
  const pool = [], sp = L.spawn.player, nPool = opts.pool ?? 220;
  const near = lines.map((Ln, li) => li).filter((li) => Math.hypot((meta[li].ax + meta[li].bx) / 2 - sp.x, (meta[li].az + meta[li].bz) / 2 - sp.z) < 260);
  let wNear = 0; for (const li of near) wNear += meta[li].len * Math.sqrt(meta[li].dens);
  for (let i = 0; i < nPool && near.length; i++) {
    let u = r() * wNear, li = near[0]; for (const j of near) { u -= meta[j].len * Math.sqrt(meta[j].dens); if (u <= 0) { li = j; break; } }
    const Ln = lines[li]; pool.push([li, Ln.min + (Ln.max - Ln.min) * r(), r() < 0.5 ? 1 : -1]);
  }
  const count = nWalk + standers.length + pool.length;
  const stats = { lines: lines.length, mall: meta.filter((q) => q.kind === 'mall').length, metres: Math.round(meta.reduce((a, q) => a + q.len, 0)), walkers: walkers.length, groups: groups.length, standers: standers.length, pool: pool.length, count };
  return { lines, meta, walkers, groups, standers, pool, count, stats };
}

// The pool (layout.pool, flagged ped.pool by peds.js): a big map cannot keep a street's worth of people on every
// street, so these few hundred follow the camera. Every sixth frame up to three who are over 230 m away and out of
// sight are moved to a footpath 70-200 m from the camera, out of sight (as peds.js does for a grid level's pool). When
// the camera jumps (over 80 m in a frame: a shot, a respawn) the whole pool is dealt round the new view at once
// (within 140 m: farther people are a few pixels tall).
// How many go near the camera follows the lines' densities (x3 in the disc), so a Spring Hill side street gets a few,
// the CBD all of them; at a jump most are dealt where the camera sees them.
// makeCrowdPool(G, layout) -> { update() }   (peds.js's list is G.game.world.peds.peds, read each frame)
export function makeCrowdPool(G, C) {
  const r = makeRng('bne-crowd-pool'), GS = 64, grid = new Map();
  // (peds.js's own line shape: no streets to cross on this level)
  const lines = C.lines.map((l) => ({ ...l, stop: undefined, pool: true, cross: [] })), meta = C.meta;
  lines.forEach((Ln, li) => {
    const q = meta[li], n = Math.max(1, Math.ceil(q.len / 32)), seen = new Set();
    for (let i = 0; i <= n; i++) {
      const x = q.ax + (q.bx - q.ax) * i / n, z = q.az + (q.bz - q.az) * i / n, key = Math.floor(x / GS) * 65536 + Math.floor(z / GS);
      if (seen.has(key)) continue; seen.add(key); (grid.get(key) || grid.set(key, []).get(key)).push(li);
    }
  });
  const latAt = (Ln, s) => Ln.lat + Ln.k * (s - Ln.s0);
  const near = (cx, cz, R) => {
    const out = new Set();
    for (let gx = Math.floor((cx - R) / GS); gx <= Math.floor((cx + R) / GS); gx++) for (let gz = Math.floor((cz - R) / GS); gz <= Math.floor((cz + R) / GS); gz++) for (const li of grid.get(gx * 65536 + gz) || []) out.add(li);
    return [...out];
  };
  const _a = { x: 0, y: 0, z: 0 }, _b = { x: 0, y: 0, z: 0 };
  const inSight = (x, z) => {
    const cam = G.camera.position, dx = x - cam.x, dz = z - cam.z, d = Math.hypot(dx, dz);
    if (d < 40) return true;
    const e = G.camera.matrixWorld.elements;
    if (-(dx * e[8] + dz * e[10]) < d * 0.3) return false;
    _a.x = cam.x; _a.y = Math.max(1.7, cam.y); _a.z = cam.z; _b.x = x; _b.y = G.groundY(x, z) + 1.6; _b.z = z;
    return G.collision.lineOfSight(_a, _b);
  };
  function put(ped, Ln, s) {
    const o = (r() * 2 - 1) * Ln.w, x = Ln.axis === 'x' ? s : latAt(Ln, s) + o, z = Ln.axis === 'x' ? latAt(Ln, s) + o : s, c = ped.char;
    c.pos.set(x, G.groundY(x, z), z); ped.line = Ln; ped.off = o; ped.dir = r() < 0.5 ? 1 : -1; ped.state = 'walk'; ped.lead = null; ped.speed = ped.walk;
    const k = Ln.k * ped.dir; c.heading = Ln.axis === 'x' ? Math.atan2(ped.dir, k) : Math.atan2(k, ped.dir);
  }
  // a point on a weighted line, rMin..rMax from the camera, hidden if asked: [line, s] or null
  function pick(cand, wSum, cx, cz, rMin, rMax, hidden) {
    for (let t = 0; t < 12; t++) {
      let u = r() * wSum, li = cand[0]; for (const j of cand) { u -= meta[j].len * meta[j].dens; if (u <= 0) { li = j; break; } }
      const Ln = lines[li], s = Ln.min + (Ln.max - Ln.min) * r(), x = Ln.axis === 'x' ? s : latAt(Ln, s), z = Ln.axis === 'x' ? latAt(Ln, s) : s, d = Math.hypot(x - cx, z - cz);
      if (d < rMin || d > rMax || (hidden && inSight(x, z))) continue;
      // (dealt at a jump: four in five tries must land in sight, so most of the pool is on the streets in view, not
      // behind the camera or the next block)
      if (!hidden && t < 9 && r() < 0.8 && !inSight(x, z)) continue;
      return [Ln, s];
    }
    return null;
  }
  let lx = NaN, lz = NaN, frame = 0;
  const stats = { deals: 0, moved: 0 };
  return {
    stats,
    update() {
      const peds = G.game?.world?.peds?.peds; if (!peds || !G.camera) return;
      // once: the standers out of the street furniture they were placed in (peds.js resolves a spawn at level.curbH,
      // 0.15 m, which on this level's terrain, 10-60 m up, misses every collider; walkers right themselves as they walk)
      if (!stats.standers) {
        stats.standers = { n: 0, moved: 0 }; const c = { x: 0, z: 0 };
        for (const p of peds) {
          if (p.state !== 'stand' || !p.alive) continue; stats.standers.n++;
          const q = p.char.pos; c.x = q.x; c.z = q.z; G.collision.resolveCircle(c, 0.33, { y: q.y, height: 1.8 });
          if (Math.hypot(c.x - q.x, c.z - q.z) > 0.01) { q.x = c.x; q.z = c.z; q.y = G.groundY(c.x, c.z); stats.standers.moved++; }
        }
      }
      const cam = G.camera.position, jump = !(Math.hypot(cam.x - lx, cam.z - lz) < 80); lx = cam.x; lz = cam.z; frame++;
      if (jump) {
        G.camera.updateMatrixWorld();   // (a shot has just moved it: its matrix is last frame's until the render)
        const cand = near(cam.x, cam.z, 150); if (!cand.length) return;
        let wSum = 0; for (const li of cand) wSum += meta[li].len * meta[li].dens;
        let want = Math.round(wSum * 1.5); stats.deals++;   // (x1.5 the lines' densities: about half of a line's length lies in the disc, so x3 there)
        for (const p of peds) {
          if (!p.pool || !p.alive || p.state === 'flee' || want <= 0) continue;
          const q = pick(cand, wSum, cam.x, cam.z, 6, 140, false); if (q) { put(p, q[0], q[1]); want--; }
        }
        return;
      }
      if (frame % 6 !== 3) return;
      // (only while the camera's surroundings have fewer of the pool than their footpaths call for: a quiet street
      // keeps a few, not the whole pool)
      const cand = near(cam.x, cam.z, 200); if (!cand.length) return;
      let wSum = 0; for (const li of cand) wSum += meta[li].len * meta[li].dens;
      let have = 0; for (const p of peds) if (p.pool && p.alive && (p.char.pos.x - cam.x) ** 2 + (p.char.pos.z - cam.z) ** 2 < 200 * 200) have++;
      let moved = 0, room = Math.round(wSum * 1.5) - have;
      for (let k = (frame / 6 | 0) % 4; k < peds.length && moved < 3 && room > 0; k += 4) {
        const p = peds[k]; if (!p.pool || !p.alive || p.state === 'flee') continue;
        const q0 = p.char.pos; if ((q0.x - cam.x) ** 2 + (q0.z - cam.z) ** 2 < 230 * 230 || inSight(q0.x, q0.z)) continue;
        const q = pick(cand, wSum, cam.x, cam.z, 70, 200, true); if (q) { put(p, q[0], q[1]); moved++; room--; stats.moved++; }
      }
    },
  };
}
