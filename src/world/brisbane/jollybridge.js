// William Jolly Bridge (Brisbane; opened 30 Mar 1932; Grey St, South Brisbane <-> Coronation Dr / Petrie Tce side). Brisbane only.
// Tags: [D] data  [S] sourced (Wikipedia "William Jolly Bridge" + Commons photos)  [I] inferred from photos, not measured.
//   [D] map.bridges 507752007 (109-pt outline) bumps put the four piers on the axis at chainage ~10 / 80 / 153 / 225 m (z 453 / 522 / 594 / 666); the bridge ways 147405343 (+ 219383840 Grey St) are
//       bridge:true, layer 2, atGrade:false, so nothing else draws or drives them: this module IS the deck (walkable + drivable colliders, like kpbridge.js).
//   [S] 1932, AE Harding Frew (Art Deco); steel through-arch ribs encased in gunited concrete (light "porphyry" cream); three 72.5 m main spans; two river piers on 8.5 m caissons; four ornamental
//       towers on the end piers (stepped crown, spire, balcony); cast concrete balustrade; 16-span southern viaduct ramping down to Grey St; floodlit since 1974; 4 lanes + 2 footpaths.
//   [I] deck RL 11 over the river; rib rise ~6.5 m (photos), springing at 1/5 span, bowed legs to the piers; piers 27 x 9 m; deck 21.2 m wide; lamp poles every 24 m.
// structure  one merged vertex-coloured mesh;  lights  one unlit HDR mesh bound to tod glow.fixtures (off by day).
import * as THREE from 'three';
import { Acc, member, obox, tube, makePath, lerpK } from './kpbridge.js';

const CREAM = 0xe6dec6, CREAM2 = 0xd6cdb3, PLINTH = 0x8a8472, ASPH = 0x4b4b4d, FOOT = 0xcdc6b2, POLE = 0x7d8580, DARK = 0x4a4538;

// End-blend weight: 0 beyond E metres from either end of a deck of length TOT, rising smoothly to 1 at the very end (L41: decks meet the ground at every lateral offset, no lip).
export const endW = (d, TOT, E) => { const e = Math.min(d, TOT - d); if (e >= E) return 0; const s = 1 - Math.max(0, e) / E; return s * s * (3 - 2 * s); };

// One deck-surface cell between four corner points (p00,p01,p11,p10 around the cell): an up-facing top (2 tris) and a down-facing underside th lower (2 tris), so the surface can follow terrain that differs laterally.
export function deckCell(S, hex, p00, p01, p11, p10, th = 0.5) {
  const put = (a, b, c, up) => { const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]); if ((ny >= 0) === up) S.tri(a, b, c, hex); else S.tri(a, c, b, hex); };
  put(p00, p01, p11, true); put(p00, p11, p10, true);
  const dn = (p) => [p[0], p[1] - th, p[2]];
  put(dn(p00), dn(p01), dn(p11), false); put(dn(p00), dn(p11), dn(p10), false);
}

// Walkable/drivable colliders for a bridge strip: rows 1 m in z, scan-converted from the deck outline polygon (so a diagonal deck never leaves AABB overhangs).
// frames: array of {x,z,nx,nz}, half = half width; yAt(d) -> deck surface; nearest(x,z) -> d.
// opt.blend = { E, ground(x,z), TOT }: within E m of either end the surface is blended per piece to ground+0.02 (so it meets terrain exactly at the end at any lateral offset); opt.minX clips the deck (playable edge).
export function rasterDeck(col, frames, half, yAt, nearest, tag = 'prop', opt = {}) {
  const poly = [];
  for (const f of frames) poly.push([f.x + f.nx * half, f.z + f.nz * half]);
  for (let i = frames.length - 1; i >= 0; i--) { const f = frames[i]; poly.push([f.x - f.nx * half, f.z - f.nz * half]); }
  let z0 = 1e9, z1 = -1e9; for (const p of poly) { z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  const bl = opt.blend, minX = opt.minX ?? -1e9;
  const yPt = (x, zc) => { const d = nearest(x, zc), b = yAt(d); if (!bl) return b; const w = endW(d, bl.TOT, bl.E); return w ? b + ((bl.target ? bl.target(x, zc, d, b) : bl.ground(x, zc) + 0.02) - b) * w : b; };   // blend.target(x,z,d,b) overrides the default ground+0.02 target
  let n = 0;
  // one row [zlo, zhi) of the deck: scan-convert, split into pieces by deck height; rows inside an end blend zone are halved twice (0.25 m) so the terrain slope never makes a > 0.25 m step between rows
  const row = (zlo, zhi) => {
    const zc = (zlo + zhi) / 2, xs = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if ((a[1] <= zc) === (b[1] <= zc)) continue;
      xs.push(a[0] + (b[0] - a[0]) * (zc - a[1]) / (b[1] - a[1]));
    }
    xs.sort((p, q) => p - q);
    const ivs = [];
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] >= 0.05 && xs[i + 1] >= minX) ivs.push([Math.max(xs[i], minX), xs[i + 1]]);
    if (bl && zhi - zlo > 0.3 && ivs.some(([xa, xb]) => [xa, (xa + xb) / 2, xb].some((x) => endW(nearest(x, zc), bl.TOT, bl.E) > 0))) { const zm = (zlo + zhi) / 2; row(zlo, zm); row(zm, zhi); return; }
    for (const [xa0, xb0] of ivs) {
      // a row on a diagonal deck is long: split it until the deck height is within 0.12 m across each piece (0.5 m minimum pieces inside an end blend zone, where terrain varies laterally)
      const put = (xa, xb) => {
        const ya = yPt(xa, zc), yb = yPt(xb, zc), xm = (xa + xb) / 2, ym = yPt(xm, zc);   // the middle too: a row crossing a diagonal deck end can be equal at both ends and lower between
        if ((Math.abs(ya - yb) > 0.12 || Math.abs(ym - (ya + yb) / 2) > 0.06) && xb - xa > (bl ? 0.5 : 1.2)) { put(xa, xm); put(xm, xb); return; }
        const y = Math.max(ya, yb, ym);
        col.addBox({ minX: xa, maxX: xb, minZ: zlo, maxZ: zhi, y0: y - 0.5, y1: y, tag, deck: true }); n++;
      };
      put(xa0, xb0);
    }
  };
  for (let z = Math.floor(z0); z < z1; z += 1) row(z, z + 1);
  return n;
}

// L46: street-furniture pole colliders (furniture.js, ground-level lamps and power poles) that stand in the carriageway band of a deck
// (|lateral| < band, base within 2 m of the deck surface) are removed, and so are bollard-sized props there: a car on the deck would be stopped by a pole that is only really there on the kerb line. Returns the count.
export function clearDeckPoles(col, at, nearest, TOT, band, deckY, reach = 12) {
  let n = 0;
  const inLane = (c) => {
    const pole = c.tag === 'pole';
    // (a bollard-sized prop standing in the end blend zone of the carriageway is as much a pole as a lamp: a car on lane 0 stops dead against it)
    if (!pole && !(c.tag === 'prop' && c.r <= 0.5 && c.y1 - c.y0 <= 3)) return false;
    const d = nearest(c.x, c.z), e = at(d), dx = c.x - e.x, dz = c.z - e.z;
    if (c.y0 < deckY(d) - 2) return false;   // (a lamp on the ground under the deck, or on the river bank, is not on it)
    const lat = dx * -e.uz + dz * e.ux, along = dx * e.ux + dz * e.uz;   // (beyond an end, nearest clamps to it: `along` is then the distance past the end)
    return Math.abs(lat) < band && Math.abs(along) < ((d <= 0.5 || d >= TOT - 0.5) ? reach : 0.6);
  };
  for (const c of col.circles.slice()) if (inLane(c)) { col.remove(c); n++; }
  if (col.addCircleFilter) col.addCircleFilter(inLane);   // poles the street furniture adds later (after this module) are refused the same way
  return n;
}

export function buildJollyBridge(G, L, group) {
  const t0 = performance.now();
  const stats = { draws: 0, tris: 0, ms: 0, colliders: 0, walls: 0, piers: 0 };
  const WY = L.waterY ?? 0.3;
  const gY = (x, z) => (G.groundY ? G.groundY(x, z) : L.terrainY(x, z));
  const roads = L.map.roads || [];
  const r1 = roads.find((r) => r.id === 147405343), r2 = roads.find((r) => r.id === 219383840);
  if (!r1 || !r2) return { group: null, stats };
  const pts = [...r1.pts, ...r2.pts.slice(1)];
  const { TOT, at, nearest } = makePath(pts), col = G.collision;
  const S = Acc(), Lt = Acc();
  const addWallToward = (a, b, ref, y0, y1) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; let nx = dz / l, nz = -dx / l;
    if ((ref[0] - a[0]) * nx + (ref[1] - a[1]) * nz < 0) { nx = -nx; nz = -nz; }
    col.addWall({ ax: a[0], az: a[1], bx: b[0], bz: b[1], nx, nz, y0, y1, tag: 'prop' }); stats.walls++;
  };
  // ---- axis, piers, deck profile ----
  const dP = [[-560.5, 453.5], [-549, 522], [-537.5, 594], [-525.5, 666]].map(([x, z]) => nearest(x, z));   // [D] N pylon, P1, P2, S pylon
  const dS = dP[3], DECK = 11.0;                                                                              // [I] RL 11 over the river
  const sp = at(0), ep = at(TOT);
  const E = 12, gE = (d, o) => { const e = at(d); return gY(e.x - e.uz * o, e.z + e.ux * o); };   // end blend zone [m]; ground at lateral offset o
  const latMin = (e) => Math.min(gY(e.x, e.z), gY(e.x - e.uz * 9.5, e.z + e.ux * 9.5), gY(e.x + e.uz * 9.5, e.z - e.ux * 9.5));   // lowest ground across the deck width: the ends meet the ground without a kerb
  const prof = [[0, gY(sp.x, sp.z) + 0.02], [45, DECK], [dS, DECK], [TOT, gY(ep.x, ep.z) + 0.02]];
  const deckY = (d) => { const p = at(d); return Math.max(lerpK(prof, d), latMin(p) + 0.06); };
  const surf = (d, o) => { const b = deckY(d), w = endW(d, TOT, E); return w ? b + (gE(d, o) + 0.02 - b) * w : b; };   // deck surface at lateral offset o: blended into the terrain within E m of each end
  const HS = 10.6, HR = 10.2, HRIB = 10.9, HC = 7.1;   // slab half width [I 21.2 m], balustrade line, rib centre, carriageway half width [D 14.2 m]
  const frame = (d) => { const e = at(d); return { ...e, d, y: surf(d, 0), nx: -e.uz, nz: e.ux }; };
  const pt = (f, o, dy = 0) => [f.x + f.nx * o, (o ? surf(f.d, o) : f.y) + dy, f.z + f.nz * o];
  const yawOf = (f) => Math.atan2(f.ux, f.uz);

  // ---- deck: cream slab, asphalt carriageway, kerbs, fascia beams, cross girders ----
  const STEP = 4, segs = [];
  for (let d = 0; d < TOT - 1e-6;) { const e = Math.min(TOT, d + STEP); segs.push([d, e]); d = e; }
  const zoneSeg = (d0, d1) => Math.min(d0, TOT - d1) < E;
  for (const [d0, d1] of segs) {
    const a = frame(d0), b = frame(d1);
    if (zoneSeg(d0, d1)) {   // end zone: lateral strips, each following the blended surface (the collider never sits proud of the slab)
      const NS = 16, sw = 2 * HS / NS, sub = 2;
      for (let q = 0; q < sub; q++) {
        const qa = frame(d0 + (d1 - d0) * q / sub), qb = frame(d0 + (d1 - d0) * (q + 1) / sub);
        for (let k = 0; k < NS; k++) { const c0 = -HS + k * sw, c1 = c0 + sw, cm = (c0 + c1) / 2; deckCell(S, Math.abs(cm) < HC ? ASPH : FOOT, pt(qa, c0, -0.03), pt(qb, c0, -0.03), pt(qb, c1, -0.03), pt(qa, c1, -0.03)); }
      }
      for (const sd of [1, -1]) member(S, CREAM, pt(a, sd * (HS - 0.3), -1.15), pt(b, sd * (HS - 0.3), -1.15), 0.6, 1.45);
      continue;
    }
    member(S, FOOT, pt(a, 0, -0.33), pt(b, 0, -0.33), 2 * HS, 0.6);
    member(S, ASPH, pt(a, 0, -0.025), pt(b, 0, -0.025), 2 * HC, 0.05);
    for (const sd of [1, -1]) {
      member(S, CREAM, pt(a, sd * HC, 0.08), pt(b, sd * HC, 0.08), 0.35, 0.16);
      member(S, CREAM, pt(a, sd * (HS - 0.3), -1.15), pt(b, sd * (HS - 0.3), -1.15), 0.6, 1.45);
      member(Lt, 0xfff0d0, pt(a, sd * (HS - 0.62), -1.7), pt(b, sd * (HS - 0.62), -1.7), 0.1, 0.06);
    }
  }
  for (let d = 3; d < TOT; d += 6) { if (Math.min(d, TOT - d) < E) continue; const f = frame(d); member(S, CREAM2, pt(f, -HS + 0.7, -1.25), pt(f, HS - 0.7, -1.25), 0.5, 0.9); }
  stats.colliders += rasterDeck(col, Array.from({ length: Math.ceil(TOT / 2) + 1 }, (_, i) => frame(Math.min(TOT, i * 2))), HS, deckY, nearest, 'prop', { blend: { E, TOT, ground: gY } });
  stats.polesCleared = clearDeckPoles(col, at, nearest, TOT, HC + 0.5, deckY);

  // ---- balustrades: cast concrete panels + posts; thin collider walls facing the deck; lamp poles every 24 m ----
  for (const sd of [1, -1]) {
    for (let k = 0; k < segs.length; k++) {
      const [d0, d1] = segs[k], a = frame(d0), b = frame(d1), pa = pt(a, sd * HR), pb = pt(b, sd * HR);
      member(S, CREAM, [pa[0], pa[1] + 0.55, pa[2]], [pb[0], pb[1] + 0.55, pb[2]], 0.28, 0.75);
      member(S, CREAM2, [pa[0], pa[1] + 1.02, pa[2]], [pb[0], pb[1] + 1.02, pb[2]], 0.4, 0.14);
      if (k % 2 === 0) member(S, CREAM, pa, [pa[0], pa[1] + 1.2, pa[2]], 0.42, 0.42);
      const c0 = pt(a, 0), c1 = pt(b, 0);
      const w0 = Math.max(d0, 2), w1 = Math.min(d1, TOT - 2);   // no wall on the last 2 m at each end: walk on/off the deck at any lateral offset
      if (w1 - w0 > 0.5) { const wa = pt(frame(w0), sd * HR), wb = pt(frame(w1), sd * HR); addWallToward([wa[0], wa[2]], [wb[0], wb[2]], [(c0[0] + c1[0]) / 2, (c0[2] + c1[2]) / 2], Math.min(wa[1], wb[1]) - 0.3, Math.max(wa[1], wb[1]) + 2.3); }
    }
    for (let d = 14; d < TOT - 4; d += 24) {
      const f = frame(d), p = pt(f, sd * (HR + 0.05)), top = [p[0], p[1] + 8.6, p[2]], arm = pt(f, sd * (HR - 2.2), 8.75);
      member(S, POLE, p, top, 0.17, 0.17); member(S, POLE, top, arm, 0.1, 0.1);
      member(Lt, 0xfff2cc, [arm[0], arm[1] - 0.1, arm[2]], [arm[0], arm[1] - 0.1, arm[2] + 0.001], 0.5, 0.14);
    }
  }

  // ---- river piers + pylons: stepped cream shafts on dark plinths down to the bed (y -3.6); 4 towers each with balcony, crown and spire ----
  const BED = -3.6, PW = 27, PL = 9;
  dP.forEach((d, i) => {
    const f = frame(d), yaw = yawOf(f), g = Math.min(gY(f.x, f.z), gY(...pt(f, -9).filter((_, j) => j !== 1)), gY(...pt(f, 9).filter((_, j) => j !== 1)));
    const yB = Math.min(g - 1.2, BED), wet = g < WY + 1, yT = f.y - 0.62;
    const yP = wet ? WY + 1.4 : Math.min(g + 0.6, yT - 1);
    obox(S, PLINTH, f.x, (yB + yP) / 2, f.z, PW + 1.2, yP - yB, PL + 1.2, yaw);
    obox(S, CREAM, f.x, (yP + yT) / 2, f.z, PW, yT - yP, PL, yaw);
    for (let k = 1; k <= 3; k++) { const y = yP + (yT - yP) * k / 4; if (y < yT - 0.6) obox(S, CREAM2, f.x, y, f.z, PW + 0.5, 0.4, PL + 0.5, yaw); }
    if (wet) col.addBox({ minX: f.x - 15, maxX: f.x + 15, minZ: f.z - 4.8, maxZ: f.z + 4.8, y0: yB, y1: yT - 0.05, tag: 'prop' }), stats.colliders++;
    for (const sd of [1, -1]) {   // the ornamental towers
      const c = pt(f, sd * 12.0), y = f.y;
      obox(S, CREAM, c[0], y + 3.1, c[2], 2.8, 7.4, 3.6, yaw);
      obox(S, DARK, c[0], y + 3.4, c[2], 1.3, 3.0, 3.75, yaw);                // arched opening (dark) through the tower
      obox(S, CREAM2, c[0] - f.nx * sd * 0.2, y + 2.0, c[2] - f.nz * sd * 0.2, 3.5, 0.3, 4.4, yaw);   // balcony
      obox(S, CREAM2, c[0], y + 6.95, c[2], 3.4, 0.5, 4.2, yaw);              // stepped crown
      obox(S, CREAM, c[0], y + 7.55, c[2], 2.3, 0.8, 2.9, yaw);
      tube(S, POLE, [c[0], y + 7.9, c[2]], [c[0], y + 12, c[2]], 0.2, 0.04, 6, true);   // spire
      member(Lt, 0xffe6b8, [c[0], y + 6.6, c[2]], [c[0], y + 6.62, c[2]], 0.6, 0.3);
    }
    stats.piers++;
  });

  // ---- the three arch spans: two ribs per span outside the balustrade (crown +6.5 m, springing at 1/5 span), bowed legs to the piers, hangers, cross braces ----
  const RISE = 6.5;
  const hRib = (t) => (t < 0.2 ? -6.0 * Math.pow(1 - t / 0.2, 1.7) : t > 0.8 ? -6.0 * Math.pow(1 - (1 - t) / 0.2, 1.7) : RISE * (1 - Math.pow((t - 0.5) / 0.3, 2)));
  for (let i = 0; i < 3; i++) {
    const dA = dP[i], dB = dP[i + 1], Ls = dB - dA, N = 22;
    const ribPt = (sd, t, dy = 0) => { const f = frame(dA + Ls * t); return pt(f, sd * HRIB, hRib(t) + dy); };
    for (const sd of [1, -1]) {
      for (let k = 0; k < N; k++) {
        const t0_ = k / N, t1_ = (k + 1) / N;
        member(S, CREAM, ribPt(sd, t0_), ribPt(sd, t1_), 1.4, 1.5);
        if (t0_ >= 0.18 && t1_ <= 0.82) member(Lt, 0xffe3b0, ribPt(sd, t0_, -0.65), ribPt(sd, t1_, -0.65), 0.1, 0.12);
      }
      for (let t = 0.24; t < 0.78; t += 0.08) {   // hangers (rib -> deck edge)
        const f = frame(dA + Ls * t), p = pt(f, sd * HRIB, 0), top = ribPt(sd, t);
        member(S, CREAM2, [p[0], p[1] + 0.1, p[2]], [top[0], top[1] - 0.6, top[2]], 0.22, 0.22);
      }
    }
    for (const t of [0.34, 0.5, 0.66]) member(S, CREAM2, ribPt(1, t, -0.2), ribPt(-1, t, -0.2), 0.5, 0.6);   // lighter arched cross-braces
  }

  // ---- southern viaduct (16 bays down to Grey St): paired piers, spandrel arches, cross beams ----
  {
    const nB = 16, bay = (TOT - dS) / nB;
    for (let i = 1; i <= nB; i++) {
      const d = dS + i * bay; if (d > TOT - 1) break;
      const f = frame(d), yaw = yawOf(f);
      for (const sd of [1, -1]) {
        const c = pt(f, sd * 8.4), g = gY(c[0], c[2]);
        if (f.y - g > 1.6) obox(S, CREAM, c[0], (f.y - 0.8 + g - 0.3) / 2, c[2], 2.2, f.y - 0.8 - (g - 0.3), 2.0, yaw);
      }
      if (f.y - gY(f.x, f.z) > 1.6) member(S, CREAM2, pt(f, -8.4, -1.0), pt(f, 8.4, -1.0), 1.6, 0.6);
      if (i === nB) continue;
      const fn = frame(Math.min(TOT, d + bay));
      for (const sd of [1, -1]) {
        const ca = pt(f, sd * 8.4), cb = pt(fn, sd * 8.4), gm = gY((ca[0] + cb[0]) / 2, (ca[2] + cb[2]) / 2), yb = Math.min(ca[1], cb[1]) - 0.8, rise = Math.min(2.4, (yb - gm - 0.2) * 0.8);
        if (rise < 0.8) continue;
        let prev = [ca[0], yb - rise, ca[2]];
        for (let k = 1; k <= 6; k++) { const u = k / 6, q = [ca[0] + (cb[0] - ca[0]) * u, yb - rise + rise * Math.sin(Math.PI * u), ca[2] + (cb[2] - ca[2]) * u]; member(S, CREAM, prev, q, 0.7, 0.5); prev = q; }
      }
    }
  }

  // ---- assemble ----
  const out = new THREE.Group(); out.name = 'bne_jollybridge'; group.add(out);
  const geo = S.geo(), mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.02 }));
  mesh.name = 'jollybridge_structure'; out.add(mesh); stats.draws++; stats.tris = Math.round(geo.attributes.position.count / 3);
  if (Lt.tris()) {
    const lg = Lt.geo(), lm = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }); lm.color.setRGB(3, 3, 3);
    const lmesh = new THREE.Mesh(lg, lm); lmesh.name = 'jollybridge_lights'; lmesh.frustumCulled = false; out.add(lmesh); stats.draws++; stats.tris += Math.round(lg.attributes.position.count / 3);
    if (G.tod) G.tod.bindColor(lm, 'fixtures'); else lm.visible = false;
  }
  stats.total = Math.round(TOT); stats.dP = dP.map(Math.round);
  stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}
