// Small shared helpers for export-placements.mjs (u-place-*): deterministic hashing, polyline maths, a point grid,
// CSV for UE DataTables, and graph components. Pure JS, game frame (x east, z south, metres) unless said otherwise.
import fs from 'node:fs';

export const TAU = Math.PI * 2;
export const wrapPi = (a) => { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };
// deterministic [0, 1) from any number of numbers (ids, rounded positions). No Math.random anywhere in the exporter:
// two runs on the same data must write byte-identical files, so a diff of out/ means the data changed.
export function hashN(...v) {
  let h = 0x811c9dc5 >>> 0;
  for (const n of v) { let x = Math.floor(Number(n) * 1000) | 0; for (let k = 0; k < 4; k++) { h ^= x & 255; h = Math.imul(h, 16777619) >>> 0; x >>= 8; } }
  h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
export const hashStr = (s) => { let h = 7; for (const c of String(s || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
export const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;

// heading convention of the game (streetdata.js): h = atan2(dx, dz), direction (sin h, cos h); left of h = (cos h, -sin h)
export const headingOf = (ax, az, bx, bz) => Math.atan2(bx - ax, bz - az);
export const leftOf = (h) => [Math.cos(h), -Math.sin(h)];

export function polyLen(P) { let s = 0; for (let i = 1; i < P.length; i++) s += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return s; }

// offset a polyline [[x, z]...] by `off` metres to the LEFT of its direction, mitred at the joints (the mitre is
// limited to 2x so a hairpin does not throw a point far away)
export function offsetPoly(P, off) {
  if (!off) return P.map((p) => [p[0], p[1]]);
  const n = P.length, out = [];
  const nrm = (i) => { const h = headingOf(P[i][0], P[i][1], P[i + 1][0], P[i + 1][1]); return leftOf(h); };
  for (let i = 0; i < n; i++) {
    let nx, nz;
    if (i === 0) [nx, nz] = nrm(0);
    else if (i === n - 1) [nx, nz] = nrm(n - 2);
    else {
      const a = nrm(i - 1), b = nrm(i); let mx = a[0] + b[0], mz = a[1] + b[1]; const l = Math.hypot(mx, mz);
      if (l < 1e-6) { [nx, nz] = b; } else { mx /= l; mz /= l; const c = Math.max(0.5, mx * b[0] + mz * b[1]); nx = mx / c; nz = mz / c; }
    }
    out.push([P[i][0] + nx * off, P[i][1] + nz * off]);
  }
  return out;
}

// resample so no segment is longer than `step` (keeps the original vertices: corners stay sharp)
export function densify(P, step) {
  const out = [P[0]];
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / step);
    for (let k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  }
  return out;
}

// cut a polyline where it leaves a circle (cx, cz, r) at its start (fromStart) or its end; returns null if nothing
// is left outside
export function clipCircle(P, cx, cz, r, fromStart) {
  const Q = fromStart ? P : [...P].reverse();
  const inside = (p) => Math.hypot(p[0] - cx, p[1] - cz) < r;
  if (!inside(Q[0])) return P;
  let i = 0; while (i < Q.length && inside(Q[i])) i++;
  if (i >= Q.length) return null;
  // the crossing on segment i-1 -> i (solve |a + t(b-a) - c| = r)
  const a = Q[i - 1], b = Q[i], dx = b[0] - a[0], dz = b[1] - a[1], fx = a[0] - cx, fz = a[1] - cz;
  const A = dx * dx + dz * dz, B = 2 * (fx * dx + fz * dz), C = fx * fx + fz * fz - r * r, disc = Math.max(0, B * B - 4 * A * C);
  const t = Math.max(0, Math.min(1, (-B + Math.sqrt(disc)) / (2 * A || 1)));
  const R = [[a[0] + dx * t, a[1] + dz * t], ...Q.slice(i)];
  return fromStart ? R : R.reverse();
}

// point at arc length s along P: { x, z, h }
export function pointAt(P, s) {
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (s <= d || i === P.length - 1) { const t = d ? Math.max(0, Math.min(1, s / d)) : 0; return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, h: headingOf(a[0], a[1], b[0], b[1]) }; }
    s -= d;
  }
  return { x: P[0][0], z: P[0][1], h: 0 };
}

// a uniform grid of points (or items with x, z) for "anything within r"
export function pointGrid(size = 16) {
  const m = new Map(), key = (i, j) => i * 100003 + j;
  return {
    add(x, z, item) { const k = key(Math.floor(x / size), Math.floor(z / size)); let l = m.get(k); if (!l) m.set(k, (l = [])); l.push([x, z, item]); },
    near(x, z, r) {
      const out = [];
      for (let i = Math.floor((x - r) / size); i <= Math.floor((x + r) / size); i++) for (let j = Math.floor((z - r) / size); j <= Math.floor((z + r) / size); j++) {
        const l = m.get(key(i, j)); if (l) for (const e of l) if (Math.hypot(e[0] - x, e[1] - z) <= r) out.push(e);
      }
      return out;
    },
    nearest(x, z, r, filter) { let best = null, bd = r; for (const e of this.near(x, z, r)) { const d = Math.hypot(e[0] - x, e[1] - z); if (d <= bd && (!filter || filter(e[2]))) { bd = d; best = e; } } return best ? { item: best[2], d: bd, x: best[0], z: best[1] } : null; },
  };
}

// CSV for a UE DataTable import: the first column is the row name (UE names it "Name" or leaves it blank; any header
// works because the importer takes the first column as the row key and matches the other headers to the row struct's
// property names). Values with commas, quotes or newlines are quoted.
export function writeCSV(file, header, rows) {
  const q = (v) => { if (v === null || v === undefined) return ''; const s = typeof v === 'number' ? String(v) : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  fs.writeFileSync(file, [header.join(','), ...rows.map((r) => r.map(q).join(','))].join('\n') + '\n');
}

// strongly connected components of a directed graph (n nodes, adjacency lists); iterative Tarjan
export function scc(n, adj) {
  const index = new Int32Array(n).fill(-1), low = new Int32Array(n), on = new Uint8Array(n), comp = new Int32Array(n).fill(-1), stack = [];
  let idx = 0, nc = 0;
  for (let s = 0; s < n; s++) {
    if (index[s] >= 0) continue;
    const work = [[s, 0]]; index[s] = low[s] = idx++; stack.push(s); on[s] = 1;
    while (work.length) {
      const top = work[work.length - 1], v = top[0], A = adj[v];
      if (top[1] < A.length) {
        const w = A[top[1]++];
        if (index[w] < 0) { index[w] = low[w] = idx++; stack.push(w); on[w] = 1; work.push([w, 0]); }
        else if (on[w]) low[v] = Math.min(low[v], index[w]);
      } else {
        work.pop(); if (work.length) { const u = work[work.length - 1][0]; low[u] = Math.min(low[u], low[v]); }
        if (low[v] === index[v]) { let w; do { w = stack.pop(); on[w] = 0; comp[w] = nc; } while (w !== v); nc++; }
      }
    }
  }
  return { comp, count: nc };
}
// connected components of an undirected graph given as edge pairs (union-find)
export function components(n, edges) {
  const p = Int32Array.from({ length: n }, (_, i) => i), f = (a) => { while (p[a] !== a) { p[a] = p[p[a]]; a = p[a]; } return a; };
  for (const [a, b] of edges) { const x = f(a), y = f(b); if (x !== y) p[x] = y; }
  const comp = new Int32Array(n); for (let i = 0; i < n; i++) comp[i] = f(i);
  return comp;
}
