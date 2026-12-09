// Goodwill Bridge (Brisbane; opened 21 Oct 2001; Cox Rayner + Arup): the steel through-arch pedestrian / cycle bridge from the Maritime Museum / South Bank (south-west) to Gardens Point / QUT (north-east). Brisbane only.
// BACKDROP ONLY: [D] the whole deck lies at z 1710..2054, 115-460 m beyond the playable edge (maxZ 1594.76) behind the 400 m barrier boxes, so it has NO colliders (like storybridge.js / kpcliffs.js).
// Tags: [D] data  [S] sourced (Wikipedia "Goodwill Bridge", Qld Parliament fact sheet, Structurae)  [I] inferred from Commons photos (P1180678, P1170252, P1290604) and the OSM outline, not measured.
//   [D] OSM elevatedPaths 48165482 (cycleway, layer 2, 24 pts, 480 m). OSM way starts at the South Bank end (435.6,2054.5) and ends at the Gardens Point / QUT end (751.4,1709.9). The outline has a notch at chainage 271-296 = the pavilion pier.
//   [S] steel through arch, main span 102 m, arch ~15 m high (fact sheet 14 m), clearance ~13 m, deck ~6.5 m; a 30 m x 6 m pavilion marks the start of the main span; ~45 piles.
//   [I] from the SB end: glazed rampart on grey columns (d 0-180), V-shaped white pier (d 180), lens-shaped light-grey through arch (d 180-283), pavilion pier with a tapered grey mast and cable fans (d 283), the Gardens Point approach on low piers (d 296-480);
//       deck beige-grey with yellow cycle lines, dark-grey balustrade, teal glass screens on the rampart.
//   Terrain is clamped beyond the DEM (z > 1752), so both ends finish in a small abutment mound with its own skirt (as kpcliffs.js).
import * as THREE from 'three';
import { Acc, member, tube, obox, lerpK, makePath, smooth } from './kpbridge.js';

const ARCH = 0xbfc4c8, ARCH2 = 0x9aa0a5, WHITE = 0xe6e6e2, GREY = 0x8c9094, DARK = 0x3c4146, DECK = 0xb3a99a, CONC = 0xc9c9c4, TEAL = 0x5f9ea8, YEL = 0xe2c040, GRASS = 0x6f8a52, ROOF = 0xdfe0dd;

export function buildGoodwill(G, L, group) {
  const t0 = performance.now();
  const stats = { draws: 0, tris: 0, ms: 0, piers: 0 };
  const WY = L.waterY ?? 0.3;
  const gY = (x, z) => (G.groundY ? G.groundY(x, z) : L.terrainY(x, z));
  const path = (L.map.elevatedPaths || []).find((e) => e.id === 48165482);
  if (!path || path.pts.length < 20) return { group: null, stats };
  const S = Acc(), Lt = Acc();
  const { TOT, at } = makePath(path.pts);
  const D_V = 180, D_P = 283, ARCHH = 15, HW = 3.25, DECKY = 13.3, BED = -3.6;
  const yGP = Math.max(gY(path.pts[path.pts.length - 1][0], path.pts[path.pts.length - 1][1]), 5) + 0.1;
  const prof = [[0, 5.2], [D_V - 30, DECKY], [D_P + 40, DECKY], [TOT, yGP]];
  const deckY = (d) => lerpK(prof, d);
  const frame = (d) => { const e = at(d); return { ...e, y: deckY(d), nx: -e.uz, nz: e.ux }; };
  const pt = (f, o, dy = 0) => [f.x + f.nx * o, f.y + dy, f.z + f.nz * o];
  const segs = []; for (let d = 0; d < TOT - 1e-6;) { const e = Math.min(TOT, d + 4); segs.push([d, e]); d = e; }
  // deck + balustrades
  for (const [d0, d1] of segs) {
    const a = frame(d0), b = frame(d1);
    member(S, GREY, pt(a, 0, -0.7), pt(b, 0, -0.7), HW * 2 - 0.6, 0.9);
    member(S, DECK, pt(a, 0, -0.1), pt(b, 0, -0.1), HW * 2, 0.2);
    member(S, YEL, pt(a, 0, 0.005), pt(b, 0, 0.005), 0.12, 0.02);   // cycle lane line
    const ramp = d1 < D_V - 4;
    for (const sd of [1, -1]) {
      const pa = pt(a, sd * HW), pb = pt(b, sd * HW);
      member(S, DARK, [pa[0], pa[1] + 1.15, pa[2]], [pb[0], pb[1] + 1.15, pb[2]], 0.08, 0.07);
      if (ramp) member(S, TEAL, [pa[0], pa[1] + 1.0, pa[2]], [pb[0], pb[1] + 1.0, pb[2]], 0.05, 1.9);   // glazed rampart screens
      else member(S, DARK, [pa[0], pa[1] + 0.45, pa[2]], [pb[0], pb[1] + 0.45, pb[2]], 0.04, 0.5);
      member(Lt, 0xbfe6ff, [pa[0], pa[1] + 0.25, pa[2]], [pb[0], pb[1] + 0.25, pb[2]], 0.05, 0.05);
    }
  }
  // columns: grey on the rampart (every 16 m), white round piers on the approach, V-pier, pavilion pier
  const col = (d, r, hex) => { const f = frame(d), g = gY(f.x, f.z), bot = Math.min(g, WY) - 1.1 > BED ? BED : Math.min(g, WY) - 1.1; if (f.y - g < 2.5 && g > WY + 0.5) return; tube(S, hex, [f.x, bot, f.z], [f.x, f.y - 1.2, f.z], r, r * 0.8, 10, false); obox(S, hex, f.x, f.y - 1.0, f.z, f.nx * 0 + 1.4, 0.5, HW * 2 - 0.4, Math.atan2(f.ux, f.uz)); stats.piers++; };
  for (let d = 14; d < D_V - 20; d += 16) col(d, 0.55, GREY);
  for (let d = D_P + 28; d < TOT - 12; d += 28) col(d, 0.8, WHITE);
  {   // V-pier: two legs splaying from a footing at the river bed to the deck edges
    const f = frame(D_V), g = gY(f.x, f.z);
    tube(S, CONC, [f.x, BED, f.z], [f.x, WY + 1, f.z], 3.2, 2.8, 12, true);
    for (const sd of [1, -1]) { tube(S, WHITE, [f.x, WY + 0.9, f.z], pt(f, sd * 4.4, -1.4), 1.3, 0.9, 10, true); }
    obox(S, WHITE, f.x, f.y - 1.0, f.z, 1.6, 0.9, 10, Math.atan2(f.ux, f.uz)); stats.piers++; void g;
  }
  const fP = frame(D_P);
  {   // pavilion pier, pavilion, mast
    tube(S, CONC, [fP.x, BED, fP.z], [fP.x, WY + 1, fP.z], 3.2, 2.8, 12, true);
    tube(S, WHITE, [fP.x, WY + 0.9, fP.z], [fP.x, fP.y - 1.2, fP.z], 1.9, 1.5, 12, false);
    obox(S, WHITE, fP.x, fP.y - 1.0, fP.z, 3.2, 0.9, HW * 2 + 1.5, Math.atan2(fP.ux, fP.uz)); stats.piers++;
    const c = pt(fP, 0), yaw = Math.atan2(fP.ux, fP.uz);
    obox(S, ROOF, c[0], fP.y + 3.5, c[2], 7.6, 0.3, 30, yaw);                                  // 30 m x 6 m pavilion roof [S]
    for (const s of [-14, -5, 5, 14]) for (const sd of [1, -1]) { const e = at(D_P + s), ff = { ...e, y: fP.y, nx: -e.uz, nz: e.ux }, p = pt(ff, sd * 3.1); member(S, WHITE, [p[0], fP.y, p[2]], [p[0], fP.y + 3.4, p[2]], 0.18, 0.18); }
    // mast: tapered grey steel, ~15 m [I], with cable fans to the deck either side
    const top = [fP.x, fP.y + 15, fP.z];
    tube(S, GREY, [fP.x, fP.y, fP.z], top, 0.55, 0.22, 8, true);
    for (const sd of [1, -1]) for (let i = 0; i < 5; i++) {
      const dd = D_P + 6 + i * 11, f2 = frame(Math.min(dd, TOT - 1)), h = 15 - i * 0.9;
      member(S, ARCH2, [fP.x, fP.y + h, fP.z], pt(f2, sd * HW, 0.2), 0.07, 0.07);
      if (i < 4) { const f3 = frame(D_P - 7 - i * 11); member(S, ARCH2, [fP.x, fP.y + h, fP.z], pt(f3, sd * HW, 0.2), 0.07, 0.07); }
    }
    Lt.add(new THREE.Matrix4().compose(new THREE.Vector3(top[0], top[1] + 0.4, top[2]), new THREE.Quaternion(), new THREE.Vector3(0.6, 0.6, 0.6)), 0xffe2b0);
  }
  // the through arch: two lens-shaped ribs on both sides of the deck (springing at the V-pier and the pavilion pier), hangers, cross-bracing
  {
    const N = 16, ribOff = HW + 0.7, pts = (sd) => { const out = []; for (let i = 0; i <= N; i++) { const t = i / N, d = D_V + (D_P - D_V) * t, f = frame(d), h = ARCHH * (1 - (2 * t - 1) ** 2); out.push([pt(f, sd * (ribOff - 0.9 * (1 - (2 * t - 1) ** 2)), 0.3 + h), f]); } return out; };
    for (const sd of [1, -1]) {
      const R = pts(sd);
      for (let i = 0; i < N; i++) tube(S, ARCH, R[i][0], R[i + 1][0], 0.5, 0.5, 6, false);
      for (let i = 1; i < N; i++) { const p = R[i][0], f = R[i][1], q = pt(f, sd * HW, 0.3); member(S, ARCH2, q, p, 0.06, 0.06); }
      for (let i = 2; i < N - 1; i += 2) { const Rb = R[i][0], Rc = pts(-sd)[i][0]; member(S, ARCH2, Rb, Rc, 0.16, 0.16); }
      for (let i = 0; i < N; i++) Lt.add(new THREE.Matrix4().compose(new THREE.Vector3(...R[i][0]), new THREE.Quaternion(), new THREE.Vector3(0.28, 0.28, 0.28)), 0xbfe6ff);
    }
  }
  // abutment mounds at both ends (own skirt, because the DEM is clamped past z 1752)
  for (const d of [0, TOT]) {
    const f = frame(d), g = gY(f.x, f.z), dir = d === 0 ? -1 : 1;
    if (g > 3) continue;
    const c = [f.x + f.ux * dir * 6, f.z + f.uz * dir * 6];
    tube(S, GRASS, [c[0], BED, c[1]], [c[0], f.y - 0.6, c[1]], 24, 9, 14, true);
    obox(S, CONC, f.x + f.ux * dir * 1.5, f.y - 0.7, f.z + f.uz * dir * 1.5, HW * 2 + 0.6, 1.3, 4, Math.atan2(f.ux, f.uz));
  }
  const out = new THREE.Group(); out.name = 'bne_goodwill'; group.add(out);
  const geo = S.geo(), mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 }));
  mesh.name = 'goodwill_structure'; out.add(mesh); stats.draws++; stats.tris = Math.round(geo.attributes.position.count / 3);
  if (Lt.tris()) {
    const lg = Lt.geo(), lm = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }); lm.color.setRGB(3, 3, 3);
    const lmesh = new THREE.Mesh(lg, lm); lmesh.name = 'goodwill_lights'; lmesh.frustumCulled = false; out.add(lmesh); stats.draws++; stats.tris += Math.round(lg.attributes.position.count / 3);
    if (G.tod) G.tod.bindColor(lm, 'fixtures'); else lm.visible = false;
  }
  void smooth;
  stats.ms = Math.round(performance.now() - t0);
  return { group: out, stats };
}
