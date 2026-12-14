// Shared palm crown. tri(a,b,c,hex) = any triangle sink (Acc.tri / S.tri). Local frame: crown base at (ox,oy,oz).
// 14 fronds: 6 upright inner (tip +1.2, r 1.8) + 8 drooping outer (tip -2.2, r 3.6). Both windings emitted (mats are not DoubleSide in kgsquare).
// hexFn(i) returns the frond colour (kgsquare: random 2-tone; instanced: 0xffffff, tinted per instance).
export function palmCrown(tri, ox, oy, oz, phase = 0, sc = 1, hexFn = () => 0x3a6a2c) {
  const fr = (a, i, ri, ym, rm, yt, rt, w) => {
    const c = Math.cos(a), s = Math.sin(a), tx = -s, tz = c, hex = hexFn(i);
    const P = (r, y, k = 0) => [ox + (c * r + tx * k) * sc, oy + y * sc, oz + (s * r + tz * k) * sc];
    const o = P(ri, 0), m1 = P(rm, ym, w), m2 = P(rm, ym, -w), t = P(rt, yt);
    tri(o, m1, t, hex); tri(o, t, m2, hex);          // front
    tri(o, t, m1, hex); tri(o, m2, t, hex);          // back winding
  };
  for (let i = 0; i < 6; i++) fr(phase + i / 6 * 6.2832 + 0.26, i, 0.15, 1.1, 1.0, 1.2, 1.8, 0.35);          // inner upright
  for (let i = 0; i < 8; i++) fr(phase + i / 8 * 6.2832, 6 + i, 0.2, 0.7, 2.0, -2.2, 3.6, 0.5 + (i & 1) * 0.08); // outer drooping
}
// crownshaft (botanic.js:112 style, for the plain palm kinds): cyl(S, 0x5a8a3a, x, y + h - 1.2, z, 0.22, 0.22, 1.2, 6)
// Usage:
//  kgsquare (replace the 9-frond loop, lines ~157-159): palmCrown((a,b,c,hx)=>S.tri(a,b,c,hx), x, gy+h, z, u, 1, () => rnd()<0.5?0x3a6a2c:0x4a7a34); cyl(S,0x5a8a3a,x,gy+h-1.2,z,0.22,0.22,1.2,6);
//  botanic/vicpark instanced (replace fr()/9-loop): const P=Acc(); palmCrown((a,b,c,hx)=>P.tri(a,b,c,hx),0,0,0,0,1,()=>0xffffff);  // then pg.deleteAttribute('color') as before; keep per-instance palmC tint
//  Instances rotate by rnd()*6 already; to vary size use M4(...,s,s,s) with s=0.85+rnd()*0.35 (botanic 'palm' kind has 1,1,1; royal 1.8/1.7/1.8 -> scale royal crown ~1.5 since trunk 14-18 m).
