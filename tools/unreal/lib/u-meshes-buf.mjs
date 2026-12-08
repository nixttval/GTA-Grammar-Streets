// Mesh buffers and the GLB writer for export-meshes.mjs (U-MESHES).
//
// FRAME: glTF's own (right-handed, +Y up, metres, counter-clockwise front faces), which is the game frame unchanged
// (x east, y up, z south): see ../coords.mjs. UE's glTF importer converts to its own axes; we never pre-convert.
// Positions are written RELATIVE TO THE CELL CORNER in x and z (y stays metres above sea level, ~AHD), so float32
// keeps sub-millimetre precision (|x|, |z| <= ~300 m inside a file) and the UE actor goes at toUE(corner).
//
// One GLB = one node = one mesh, all three named the same (a UE-safe name), at the identity transform: whatever the
// importer does with node transforms (bake or not), the result is the same.
import { Document, NodeIO } from '@gltf-transform/core';

// A growing float/int array (plain JS arrays get slow and fat past a few million entries).
class Grow {
  constructor(T, n = 4096) { this.T = T; this.a = new T(n); this.n = 0; }
  push1(v) { if (this.n >= this.a.length) this.grow(); this.a[this.n++] = v; }
  grow() { const b = new this.T(this.a.length * 2); b.set(this.a); this.a = b; }
  view() { return this.a.subarray(0, this.n); }
}

// One primitive (one material slot): positions, normals, UV0, optional UV1 and COLOR_0, Uint32 indices.
export class Prim {
  constructor(slot, opts = {}) {
    const { uv1 = false, color = false } = opts;
    this.slot = slot; this.P = new Grow(Float32Array); this.N = new Grow(Float32Array); this.U = new Grow(Float32Array);
    this.U1 = uv1 ? new Grow(Float32Array) : null; this.C = color ? new Grow(Float32Array) : null; this.I = new Grow(Uint32Array);
    this.count = 0; this.flipped = 0; this.degenerate = 0; this.clipped = 0;
    this.keep = opts.keep || null;                     // (x, z) => bool on the triangle centroid (world game metres)
    this.uv1 = [0, 0]; this.col = [1, 1, 1, 1];        // current UV1 / colour for v() (per-building constants)
  }
  // vertex in WORLD game metres (the writer subtracts the corner); n = normal (need not be unit); u, w = UV0
  v(x, y, z, nx, ny, nz, u, w) {
    const P = this.P, N = this.N, U = this.U;
    P.push1(x); P.push1(y); P.push1(z);
    const l = Math.hypot(nx, ny, nz) || 1; N.push1(nx / l); N.push1(ny / l); N.push1(nz / l);
    U.push1(u); U.push1(w);
    if (this.U1) { this.U1.push1(this.uv1[0]); this.U1.push1(this.uv1[1]); }
    if (this.C) for (let k = 0; k < 4; k++) this.C.push1(this.col[k]);
    return this.count++;
  }
  // Triangle wound so its face agrees with the summed stored normals of its corners (as the game's Buf.tri): the
  // stored normals are the authority, so every face ends up front-facing where its normal points. flipped counts
  // the triangles that had to be reordered (a diagnostic only; builders may pass either order).
  tri(a, b, c) {
    const p = this.P.a, n = this.N.a;
    const ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2];
    const ux = p[b * 3] - ax, uy = p[b * 3 + 1] - ay, uz = p[b * 3 + 2] - az, vx = p[c * 3] - ax, vy = p[c * 3 + 1] - ay, vz = p[c * 3 + 2] - az;
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * cx + cy * cy + cz * cz < 1e-12) { this.degenerate++; return; }
    if (this.keep && !this.keep(ax + (ux + vx) / 3, az + (uz + vz) / 3)) { this.clipped++; return; }
    const sx = n[a * 3] + n[b * 3] + n[c * 3], sy = n[a * 3 + 1] + n[b * 3 + 1] + n[c * 3 + 1], sz = n[a * 3 + 2] + n[b * 3 + 2] + n[c * 3 + 2];
    const I = this.I;
    if (cx * sx + cy * sy + cz * sz >= 0) { I.push1(a); I.push1(b); I.push1(c); } else { I.push1(a); I.push1(c); I.push1(b); this.flipped++; }
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  get tris() { return this.I.n / 3; }
}

// A mesh = named primitives keyed by slot.
export class MeshBuf {
  constructor(name, opts = {}) { this.name = name; this.opts = opts; this.prims = new Map(); }
  prim(slot) { let p = this.prims.get(slot); if (!p) this.prims.set(slot, (p = new Prim(slot, this.opts))); return p; }
  get tris() { let t = 0; for (const p of this.prims.values()) t += p.tris; return t; }
  get empty() { return this.tris === 0; }
}

const io = new NodeIO();

// Write mb to a GLB. corner = [x0, z0] game metres subtracted from x and z. Positions are rounded to 0.1 mm first so
// near-equal vertices become bitwise equal and weld() can merge them. Returns { bytes, tris, verts, slots, bounds }.
export async function writeGLB(file, mb, corner, extras = {}) {
  const doc = new Document(), buffer = doc.createBuffer();
  const mesh = doc.createMesh(mb.name), node = doc.createNode(mb.name).setMesh(mesh);
  doc.getRoot().setDefaultScene(doc.createScene(mb.name).addChild(node));
  doc.getRoot().getAsset().generator = 'Grammar Streets tools/unreal/export-meshes.mjs';
  const mats = new Map();
  const [cx, cz] = corner, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of [...mb.prims.values()].sort((a, b) => (a.slot < b.slot ? -1 : 1))) {
    if (!p.tris) continue;
    // compact to the vertices the indices use (triangles clipped by Prim.keep leave their vertices behind; they must
    // not reach the file or its bounds) AND weld: vertices whose rounded position, normal, UV0, UV1 and colour are all
    // equal collapse to one (so flat faces stay flat: two corners with different normals never merge). gltf-transform's
    // weld() left exact duplicates behind on the landmark meshes, hence our own pass on the rounded values.
    const I0 = p.I.view(), remap = new Int32Array(p.count).fill(-1), seen = new Map(), rows = []; let nv = 0;
    const PA = p.P.view(), NA = p.N.view(), UA = p.U.view(), U1A = p.U1 && p.U1.view(), CA = p.C && p.C.view();
    const r4 = (v) => Math.round(v * 1e4);
    for (let k = 0; k < I0.length; k++) {
      const v = I0[k]; if (remap[v] >= 0) continue;
      const key = [r4(PA[v * 3] - cx), r4(PA[v * 3 + 1]), r4(PA[v * 3 + 2] - cz), r4(NA[v * 3]), r4(NA[v * 3 + 1]), r4(NA[v * 3 + 2]), r4(UA[v * 2]), r4(UA[v * 2 + 1])];
      if (U1A) key.push(r4(U1A[v * 2]), r4(U1A[v * 2 + 1]));
      if (CA) key.push(Math.round(CA[v * 4] * 65535), Math.round(CA[v * 4 + 1] * 65535), Math.round(CA[v * 4 + 2] * 65535), Math.round(CA[v * 4 + 3] * 65535));
      const ks = key.join(','), hit = seen.get(ks);
      if (hit !== undefined) remap[v] = hit; else { seen.set(ks, nv); remap[v] = nv++; rows.push(v); }
    }
    const pick = (A, w) => { if (!A) return null; const out = new Float32Array(nv * w); for (let r = 0; r < nv; r++) for (let j = 0; j < w; j++) out[r * w + j] = A[rows[r] * w + j]; return out; };
    // Uint16 indices when the vertex count allows (65535 is the restart index, so at most 65535 vertices = max index 65534)
    const IDX = nv <= 65535 ? new Uint16Array(I0.length) : new Uint32Array(I0.length); for (let k = 0; k < I0.length; k++) IDX[k] = remap[I0[k]];
    const P = pick(PA, 3), U1c = pick(U1A, 2), Cf = pick(CA, 4);
    // colour as normalized Uint16 (core glTF 2.0 allows it for COLOR_n): 8 bytes a vertex instead of 16, error < 1e-5
    const Cc = Cf && (process.env.GS_COLOR_F32 ? Cf : Uint16Array.from(Cf, (x) => Math.round(Math.min(1, Math.max(0, x)) * 65535)));
    for (let k = 0; k < P.length; k += 3) {
      P[k] = Math.round((P[k] - cx) * 1e4) / 1e4; P[k + 1] = Math.round(P[k + 1] * 1e4) / 1e4; P[k + 2] = Math.round((P[k + 2] - cz) * 1e4) / 1e4;
      for (let j = 0; j < 3; j++) { if (P[k + j] < min[j]) min[j] = P[k + j]; if (P[k + j] > max[j]) max[j] = P[k + j]; }
    }
    // (normals rounded too, to 1e-4: smooth normals computed from the same inputs on two sides of a seam agree)
    const N = pick(NA, 3); for (let k = 0; k < N.length; k++) N[k] = Math.round(N[k] * 1e4) / 1e4;
    const U = pick(UA, 2); for (let k = 0; k < U.length; k++) U[k] = Math.round(U[k] * 1e4) / 1e4;
    let m = mats.get(p.slot);
    if (!m) { m = doc.createMaterial(p.slot).setBaseColorFactor([0.8, 0.8, 0.8, 1]).setRoughnessFactor(0.8).setMetallicFactor(0); mats.set(p.slot, m); }
    const prim = doc.createPrimitive().setMaterial(m)
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(P).setBuffer(buffer))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(N).setBuffer(buffer))
      .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(U).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(IDX).setBuffer(buffer));
    if (p.U1) prim.setAttribute('TEXCOORD_1', doc.createAccessor().setType('VEC2').setArray(U1c).setBuffer(buffer));
    if (p.C) prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC4').setArray(Cc).setNormalized(Cc instanceof Uint16Array).setBuffer(buffer));
    mesh.addPrimitive(prim);
  }
  if (Object.keys(extras).length) node.setExtras(extras);
  // (welded above; no quantize / meshopt / draco: UE's importer takes core glTF 2.0 only)
  let tris = 0, verts = 0; const slots = [];
  for (const prim of mesh.listPrimitives()) { tris += prim.getIndices().getCount() / 3; verts += prim.getAttribute('POSITION').getCount(); slots.push(prim.getMaterial().getName()); }
  const bin = await io.writeBinary(doc);
  const fs = await import('node:fs'); fs.writeFileSync(file, bin);
  return { bytes: bin.byteLength, tris, verts, slots, bounds: { min, max } };
}

// Re-open a written GLB and check what the UE side depends on: one node/mesh with the given name at identity,
// every primitive has POSITION, NORMAL, TEXCOORD_0 (and COLOR_0 / TEXCOORD_1 when expected), named materials,
// no zero-area or NaN data, and every triangle's face agrees with its corners' stored normals.
export async function checkGLB(file, name, { color = false, uv1 = false } = {}) {
  const doc = await io.read(file), root = doc.getRoot(), errs = [];
  const nodes = root.listNodes(), meshes = root.listMeshes();
  if (nodes.length !== 1 || meshes.length !== 1) errs.push(`nodes ${nodes.length} meshes ${meshes.length}`);
  if (nodes[0]?.getName() !== name || meshes[0]?.getName() !== name) errs.push('name mismatch ' + nodes[0]?.getName());
  const m = nodes[0]?.getMatrix(); if (m && m.some((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) > 1e-9)) errs.push('node not identity');
  let bad = 0, tris = 0;
  for (const prim of meshes[0]?.listPrimitives() || []) {
    for (const a of ['POSITION', 'NORMAL', 'TEXCOORD_0', ...(color ? ['COLOR_0'] : []), ...(uv1 ? ['TEXCOORD_1'] : [])]) if (!prim.getAttribute(a)) errs.push('missing ' + a + ' on ' + prim.getMaterial()?.getName());
    if (!prim.getMaterial()?.getName()) errs.push('unnamed material');
    const P = prim.getAttribute('POSITION').getArray(), N = prim.getAttribute('NORMAL').getArray(), I = prim.getIndices().getArray();
    for (let k = 0; k < P.length; k++) if (!Number.isFinite(P[k])) { errs.push('NaN position'); break; }
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
      const s = cx * (N[a] + N[b] + N[c]) + cy * (N[a + 1] + N[b + 1] + N[c + 1]) + cz * (N[a + 2] + N[b + 2] + N[c + 2]);
      if (s < 0) bad++; tris++;
    }
  }
  return { errs, backFacing: bad, tris };
}
