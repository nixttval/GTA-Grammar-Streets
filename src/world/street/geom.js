// Geometry accumulation helpers for the street module. Everything static is appended into a
// handful of buffers (one per material) and turned into one mesh each, so the whole street
// network costs a couple of dozen draw calls.
import * as THREE from 'three';

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();

// Growable typed-array storage (was JS arrays of doubles: ~1 s of pushes + GC and a second copy at build()). Positions and
// normals stay float64 until build() so tri()'s winding / degenerate tests see exactly the values the arrays held; uv and
// colour are only ever written, so they are stored as float32 straight away (build() rounded them the same way).
const grow = (a, need, Ctor) => { let n = a.length || 64; while (n < need) n *= 2; const b = new Ctor(n); b.set(a); return b; };

export class Buf {
  constructor({ uv = false, color = false } = {}) {
    this.p = new Float64Array(192); this.n = new Float64Array(192); this.i = new Uint32Array(192); this.ni = 0;
    this.uvOn = !!uv; this.cOn = !!color;
    this.uv = uv ? new Float32Array(128) : null; this.c = color ? new Float32Array(256) : null;
    this.count = 0;
    // current vertex colour / uv transform used by add helpers
    this.col = [1, 1, 1, 1];
  }
  v(x, y, z, nx = 0, ny = 1, nz = 0, u = 0, w = 0) {
    const k = this.count, o = k * 3;
    if (o + 3 > this.p.length) { this.p = grow(this.p, o + 3, Float64Array); this.n = grow(this.n, o + 3, Float64Array); }
    const p = this.p, n = this.n;
    p[o] = x; p[o + 1] = y; p[o + 2] = z; n[o] = nx; n[o + 1] = ny; n[o + 2] = nz;
    if (this.uvOn) { if (k * 2 + 2 > this.uv.length) this.uv = grow(this.uv, k * 2 + 2, Float32Array); this.uv[k * 2] = u; this.uv[k * 2 + 1] = w; }
    if (this.cOn) { if (k * 4 + 4 > this.c.length) this.c = grow(this.c, k * 4 + 4, Float32Array); const c = this.c, col = this.col; c[k * 4] = col[0]; c[k * 4 + 1] = col[1]; c[k * 4 + 2] = col[2]; c[k * 4 + 3] = col[3]; }
    return this.count++;
  }
  _tri(a, b, c) {
    if (this.ni + 3 > this.i.length) this.i = grow(this.i, this.ni + 3, Uint32Array);
    const i = this.i, k = this.ni; i[k] = a; i[k + 1] = b; i[k + 2] = c; this.ni = k + 3;
  }
  // Triangle, wound so that its face agrees with the stored normal of its first vertex.
  tri(a, b, c) {
    const p = this.p, n = this.n;
    const ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2];
    const ux = p[b * 3] - ax, uy = p[b * 3 + 1] - ay, uz = p[b * 3 + 2] - az;
    const vx = p[c * 3] - ax, vy = p[c * 3 + 1] - ay, vz = p[c * 3 + 2] - az;
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * cx + cy * cy + cz * cz < 1e-14) return; // degenerate
    const nx = n[a * 3] + n[b * 3] + n[c * 3], ny = n[a * 3 + 1] + n[b * 3 + 1] + n[c * 3 + 1], nz = n[a * 3 + 2] + n[b * 3 + 2] + n[c * 3 + 2];
    if (cx * nx + cy * ny + cz * nz >= 0) this._tri(a, b, c); else this._tri(a, c, b);
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  // Flat quad from four points [x,y,z] in ring order, with one normal. uvs optional [[u,v] x4].
  flat(p0, p1, p2, p3, n = [0, 1, 0], uvs = null) {
    const P = [p0, p1, p2, p3], id = [];
    for (let k = 0; k < 4; k++) id.push(this.v(P[k][0], P[k][1], P[k][2], n[0], n[1], n[2], uvs ? uvs[k][0] : 0, uvs ? uvs[k][1] : 0));
    this.quad(id[0], id[1], id[2], id[3]);
  }
  // Axis-aligned horizontal rectangle at height y (normal up). uv maps to the rect [u0,v0,u1,v1].
  rectY(x0, z0, x1, z1, y, uvr = null) {
    const u = uvr || [0, 0, 1, 1];
    this.flat([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], [0, 1, 0], [[u[0], u[1]], [u[0], u[3]], [u[2], u[3]], [u[2], u[1]]]);
  }
  // Oriented horizontal rectangle: centre (cx, cz), half-extent a along direction (dx, dz), half-extent b across.
  rectO(cx, cz, dx, dz, a, b, y, uvr = null) {
    const px = -dz, pz = dx, u = uvr || [0, 0, 1, 1];
    this.flat(
      [cx - dx * a - px * b, y, cz - dz * a - pz * b], [cx - dx * a + px * b, y, cz - dz * a + pz * b],
      [cx + dx * a + px * b, y, cz + dz * a + pz * b], [cx + dx * a - px * b, y, cz + dz * a - pz * b],
      [0, 1, 0], [[u[0], u[1]], [u[0], u[3]], [u[2], u[3]], [u[2], u[1]]]);
  }
  // Append a THREE.BufferGeometry transformed by a Matrix4. uvr remaps the geometry's 0..1 uvs.
  addGeo(geo, m, uvr = null) {
    const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv, idx = geo.index;
    const base = this.count, nv = pos.count;
    if (m) _nm.getNormalMatrix(m);
    if (pos.isInterleavedBufferAttribute || nor.isInterleavedBufferAttribute || pos.normalized || nor.normalized) {
      for (let k = 0; k < nv; k++) {
        _v.fromBufferAttribute(pos, k); _n.fromBufferAttribute(nor, k);
        if (m) { _v.applyMatrix4(m); _n.applyMatrix3(_nm).normalize(); }
        let u = 0, w = 0;
        if (this.uvOn && uv) { u = uv.getX(k); w = uv.getY(k); if (uvr) { u = uvr[0] + (uvr[2] - uvr[0]) * u; w = uvr[1] + (uvr[3] - uvr[1]) * w; } }
        this.v(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z, u, w);
      }
    } else {
      // the same arithmetic as Vector3.applyMatrix4 / applyMatrix3 / normalize, written straight into the buffers
      const need = (base + nv) * 3;
      if (need > this.p.length) { this.p = grow(this.p, need, Float64Array); this.n = grow(this.n, need, Float64Array); }
      const P = this.p, N = this.n, pa = pos.array, na = nor.array;
      const e = m ? m.elements : null, f = m ? _nm.elements : null;
      for (let k = 0, o = base * 3; k < nv; k++, o += 3) {
        let x = pa[k * 3], y = pa[k * 3 + 1], z = pa[k * 3 + 2], nx = na[k * 3], ny = na[k * 3 + 1], nz = na[k * 3 + 2];
        if (m) {
          const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
          const px = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w, py = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w, pz = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
          x = px; y = py; z = pz;
          const qx = f[0] * nx + f[3] * ny + f[6] * nz, qy = f[1] * nx + f[4] * ny + f[7] * nz, qz = f[2] * nx + f[5] * ny + f[8] * nz;
          const inv = 1 / (Math.sqrt(qx * qx + qy * qy + qz * qz) || 1);
          nx = qx * inv; ny = qy * inv; nz = qz * inv;
        }
        P[o] = x; P[o + 1] = y; P[o + 2] = z; N[o] = nx; N[o + 1] = ny; N[o + 2] = nz;
      }
      if (this.uvOn) {
        if ((base + nv) * 2 > this.uv.length) this.uv = grow(this.uv, (base + nv) * 2, Float32Array);
        const U = this.uv, ua = uv ? uv.array : null;
        for (let k = 0, o = base * 2; k < nv; k++, o += 2) {
          let u = 0, w = 0;
          if (ua) { u = uv.getX(k); w = uv.getY(k); if (uvr) { u = uvr[0] + (uvr[2] - uvr[0]) * u; w = uvr[1] + (uvr[3] - uvr[1]) * w; } }
          U[o] = u; U[o + 1] = w;
        }
      }
      if (this.cOn) {
        if ((base + nv) * 4 > this.c.length) this.c = grow(this.c, (base + nv) * 4, Float32Array);
        const C = this.c, col = this.col, c0 = col[0], c1 = col[1], c2 = col[2], c3 = col[3];
        for (let k = 0, o = base * 4; k < nv; k++, o += 4) { C[o] = c0; C[o + 1] = c1; C[o + 2] = c2; C[o + 3] = c3; }
      }
      this.count = base + nv;
    }
    const flip = m ? m.determinant() < 0 : false;
    const need = this.ni + (idx ? idx.count : nv);
    if (need > this.i.length) this.i = grow(this.i, need, Uint32Array);
    const I = this.i; let w = this.ni;
    if (idx) { for (let k = 0; k < idx.count; k += 3) { const a = idx.getX(k), b = idx.getX(k + 1), c = idx.getX(k + 2); if (flip) { I[w++] = base + a; I[w++] = base + c; I[w++] = base + b; } else { I[w++] = base + a; I[w++] = base + b; I[w++] = base + c; } } }
    else for (let k = 0; k < nv; k += 3) { if (flip) { I[w++] = base + k; I[w++] = base + k + 2; I[w++] = base + k + 1; } else { I[w++] = base + k; I[w++] = base + k + 1; I[w++] = base + k + 2; } }
    this.ni = w;
  }
  get tris() { return this.ni / 3; }
  build() {
    const g = new THREE.BufferGeometry(), nv = this.count;
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(this.p.subarray(0, nv * 3)), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(this.n.subarray(0, nv * 3)), 3));
    if (this.uvOn) g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, nv * 2), 2));
    if (this.cOn) g.setAttribute('color', new THREE.BufferAttribute(this.c.slice(0, nv * 4), 4));
    const ix = this.i.subarray(0, this.ni);
    g.setIndex(new THREE.BufferAttribute(nv > 65535 ? ix.slice() : Uint16Array.from(ix), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

// A set of named buffers, one per material.
export class Bufs {
  constructor() { this.map = new Map(); }
  get(name, opts) { let b = this.map.get(name); if (!b) { b = new Buf(opts); this.map.set(name, b); } return b; }
}

// Surface from a grid of points pts[row][col] = [x,y,z]; smooth normals from neighbours.
export function gridSurface(buf, pts) {
  const R = pts.length, C = pts[0].length, ids = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  for (let r = 0; r < R; r++) {
    ids.push([]);
    for (let c = 0; c < C; c++) {
      const p0 = pts[Math.max(0, r - 1)][c], p1 = pts[Math.min(R - 1, r + 1)][c];
      const q0 = pts[r][Math.max(0, c - 1)], q1 = pts[r][Math.min(C - 1, c + 1)];
      a.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]); b.set(q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]);
      n.crossVectors(a, b); if (n.y < 0) n.negate(); n.normalize();
      const p = pts[r][c];
      ids[r].push(buf.v(p[0], p[1], p[2], n.x, n.y, n.z));
    }
  }
  for (let r = 0; r < R - 1; r++) for (let c = 0; c < C - 1; c++) buf.quad(ids[r][c], ids[r + 1][c], ids[r + 1][c + 1], ids[r][c + 1]);
}

// Reusable matrix composer: position, rotation about Y (heading), then optional X tilt and scale.
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
export function mat(x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}

// Unit template geometries (created once, appended many times with a matrix).
export const T = {
  box: new THREE.BoxGeometry(1, 1, 1),                                   // centred unit cube
  cyl8: new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, 0.5, 0),   // open, base at y = 0, r = 1, h = 1
  cyl12: new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).translate(0, 0.5, 0),
  cyl8c: new THREE.CylinderGeometry(1, 1, 1, 8, 1, false).translate(0, 0.5, 0), // capped
  cyl16c: new THREE.CylinderGeometry(1, 1, 1, 16, 1, false).translate(0, 0.5, 0),
  disc16: new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2),        // faces +Y, r = 1
  disc24: new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2),
  discZ: new THREE.CircleGeometry(1, 20),                               // faces +Z
  sphere: new THREE.SphereGeometry(1, 12, 8),
  sphereLo: new THREE.SphereGeometry(1, 9, 5),
  plane: new THREE.PlaneGeometry(1, 1),                                 // faces +Z, centred
};

// Tapered open tube (frustum) with base radius r0 and top radius r1, height h, base at y = 0.
const _taperCache = new Map();
export function taper(r0, r1, h, seg = 10, capped = false) {
  const key = [r0, r1, h, seg, capped].join(',');
  let g = _taperCache.get(key);
  if (!g) { g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, !capped).translate(0, h / 2, 0); _taperCache.set(key, g); }
  return g;
}

// Tube along a list of points (THREE.Vector3[]), radius r (or [r0, r1] tapering), as a geometry in world space.
export function tubeAlong(points, r, seg = 8, tubular = null) {
  const curve = points.length === 2 ? new THREE.LineCurve3(points[0], points[1]) : new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const tub = tubular ?? Math.max(1, (points.length - 1) * 4);
  const g = new THREE.TubeGeometry(curve, tub, Array.isArray(r) ? r[0] : r, seg, false);
  if (Array.isArray(r)) {
    // taper: scale each ring toward its centre
    const pos = g.attributes.position, c = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i <= tub; i++) {
      const t = i / tub, k = (r[0] + (r[1] - r[0]) * t) / r[0];
      curve.getPointAt(t, c);
      for (let j = 0; j <= seg; j++) { const id = i * (seg + 1) + j; p.fromBufferAttribute(pos, id).sub(c).multiplyScalar(k).add(c); pos.setXYZ(id, p.x, p.y, p.z); }
    }
  }
  return g;
}

export const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
