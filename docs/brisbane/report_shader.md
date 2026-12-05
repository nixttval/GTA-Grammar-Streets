MATERIAL SHADER SUBSYSTEM: REUSE REPORT FOR BRISBANE ("Grammar Streets")
Files read in full: src/materials/index.js (182 lines), shader.js (698), noise.js (242), defs.js (115), assets.json, src/render/planar.js (172), src/render/wetground.js (131). I also checked the call sites in src/main.js, src/render/index.js, src/world/brisbane/{index,buildings}.js, src/data/brisbane/index.js, src/data/tod.js, src/fx/rain.js, src/fx/weather.js, src/core/assets.js, and three's WebGLPrograms.js.

==========================================================================================
(1) EVERY ABSOLUTE-Y / AXIS-ALIGNMENT DEPENDENCY
==========================================================================================
The world position is a varying, vRfWp, computed in shader.js:21 as transpose(mat3(viewMatrix))*(mvPosition.xyz - viewMatrix[3].xyz). It is true world space and includes instancing. Every height test below reads vRfWp.y (as `wp.y`) directly.

A. Absolute world y. These need a ground or building reference on hills.
| # | file:line | code | purpose | relative to what in Brisbane |
| A1 | shader.js:199 | lowWear = smoothstep(1.6, 0.1, wp.y - 0.15)*0.16 | Paint layer (uRfP1.w>0) chips near the ground. Used by brick_painted, wood_painted (every Brisbane 'timber' house, buildings.js) and paintedMetal. | Local ground: hG = wp.y - (terrainY(x,z) + 0.17). TS assumed a 0.15 m sidewalk at y=0. |
| A2 | shader.js:180 | film … smoothstep(2.4, 0.2, wp.y) | Glass (kind 6): grime film thicker near the ground. | Local ground hG, as in A1. |
| A3 | shader.js:237 | splash = smoothstep(1.4, 0.05, wp.y - 0.15)*side | Splash zone at the foot of walls. It feeds dirt (l.246) and rainV (l.267). | Local ground hG. Today it is 0 on every Brisbane wall above y=1.55 m, i.e. everywhere except the riverside. |
| A4 | shader.js:238-240 | ledge = wp.y>4.6 ? fract((wp.y-4.6)/3.5) : wp.y/4.6; drip; shelter | Streaks under each floor's ledge, and a dry band just under the overhang (shelter). Feeds streak (l.245) and rainV (l.267). | The building's own floor grid: (wp.y - bd.y0)/FLOOR with FLOOR = 3.4 (buildings.js:14). y0 = max(base, bd.y0 - …) at buildings.js:36. Do NOT use local ground for this, or the bands slant along the hill. Today the bands sit at arbitrary absolute heights, uncorrelated with the windows buildings.js places at y0 + k*3.4. |
| A5 | shader.js:253 | gut = smoothstep(0.14, 0.0, wp.y)*side | Kerb (kind 3): dark, wet gutter strip at the bottom of the kerb face. | Road surface: hR = wp.y - (terrainY + 0.02). Brisbane kerb quads run from T-0.45 to T+0.17 (world/brisbane/index.js:107), the road is at T+0.02 and the walk at T+0.17. Today gut = 0 on all Brisbane kerbs except below y=0.14 near the river. |
| A6 | shader.js:255 | arris = smoothstep(0.085, 0.15, wp.y)*side + … | Scuffed top edge of the kerb. | hR, as in A5. Today the term is 1 on every Brisbane kerb side face, so scuff (l.256-258) covers the whole face: dark blotches all over and an x1.18 brightening. This is an active visual bug, not just a missing feature. |
| A7 | shader.js:554 | lp.y -= max(vRfWp.y, 0.0)*0.5 | Planar mirror lookup: a surface at height h mirrors about y=h; this goes half way. | The mirror plane height (see 4). Only compiled under RF_PLANAR, which Brisbane does not get. |
| A8 | shader.js:146 | uvS = vec2(wp.x*0.9 + wp.z*0.7, wp.y) | Side-face noise coordinate: grime streaks, glass beads, drops, scuff, ground side-faces. | Only a texture coordinate, so absolute y is harmless. But it degenerates on walls whose run direction is perpendicular to (0.9, 0.7), i.e. walls running at about 128°/308° from +x: uvS.x is then constant along the wall and the streaks smear horizontally. On a grid city that never happened; with OSM outlines at any angle it will on some facades. Fix: uvS.x = dot(wp.xz, tanT.xz) (tanT is already computed at l.148) plus a per-face offset, or blend two projections. |
| A9 | planar.js:11,27,29,68,79,82-86 | CLIP_Y = 0.01; normal (0,1,0); runoffTopY <= 0.45 cull; camPos.y <= CLIP_Y+0.02; view.y = -view.y | Mirror about the plane y=0. | Disabled for Brisbane (see 4). If re-enabled, the "lies at road level" cull at l.68 culls nothing on hills, and the mirror is wrong everywhere above 0. |
| A10 | wetground.js:146 (makeWetGround) | no y | Uses xz only. Showcase-only; not used by Brisbane. | n/a |
| A11 | fx/weather.js:162-165 (out of scope) | r.range(-150,150), floorY: 0.004; rain.js:106 keeps only 'road', 'sidewalk' or 'alley' | Puddle rings at y≈0 within ±150 m. | For the caller: ground-relative and level-bounded. Brisbane's surfaceAt never returns 'alley' ('path' and 'lot' are skipped, which is acceptable). |

B. Axis alignment (world x/z).
| B1 | shader.js:259 | run = mix(abs(ng.x)>abs(ng.z) ? wp.z : wp.x, sAx<0.5 ? wp.x : wp.z, wy) | Kerb joint every 2.4 m (l.260-262). The side faces choose world z or x; the top faces choose by street axis. On a diagonal kerb the joints come at 2.4/cos θ, up to 3.4 m at 45°, and jump where |nx| crosses |nz|. | Needs the kerb's along-direction: run = dot(wp.xz, dirAlong). For side faces dirAlong = (-ng.z, ng.x) = ht (already at l.144). For top faces, use the direction from the street field. |
| B2 | shader.js:405-442 and noise.js:49-54 (sidewalkRaw) | sl = xz/1.5 grid | Pavement slabs are world-axis 1.5 m squares; the joints run N-S/E-W whatever the footpath's direction. Same in the JS twin. | Rotate into the street frame: (u,v) = (dot(xz,dir), dot(xz,perp)). The JS twin then needs the same direction, so it must read the same baked field. |
| B3 | shader.js:283-286 | side faces: xz = uvS + vec2(733,0); rfStreet(xz,…) | Ground-kind side faces are unwrapped "away from any street". | With the procedural rfStreet the offset dodged the streets. With a texture-backed rfStreet it would sample real map data, so gate it: call rfStreet only when `top`, else set e=1000. |
| B4 | shader.js:290-292 | two scan copies, second rotated 37° | Fine; not axis-dependent. | none |
| B5 | shader.js:284-285, 505 | top faces: tanA=(1,0,0), tanB=(0,0,1); rfNW = tanA*nt.x + tanB*nt.y + ng*nt.z | Tangent frame for top faces is not orthogonalised against a sloped ng. | Error grows with slope. Fix: tanA = normalize(tanA - ng*dot(tanA,ng)), and the same for tanB. Mapping by xz on a slope stretches the texture by 1/cos(slope): about 1% at 8°, 15% at 30°. Acceptable on roads. |
| B6 | noise.js:147-153 (feature texture) | long cracks start at multiples of 90°±14°; repair patches are axis-aligned rectangles | Patches and the main cracks read N-S/E-W. On angled streets, trench patches cut diagonally across the lanes. | Sample tRfFeat in street-frame coordinates (rotate xz by the field direction at l.346-347 and l.389). The second lookup at l.347 is already rotated by 90°. |
| B7 | index.js:87-91 / shader.js:372-379 | RF_TERMINAL_X/Z, level.terminalJunction | TS-only resurfaced junction, square in world axes (max(junction.x, junction.y)). | Brisbane has no terminalJunction, so this is off. |
| B8 | shader.js:327, 93; noise.js:58 | mod(d, 3.3) | Lane pitch hard-coded at 3.3 m and symmetric about the centreline. | See (3). |

C. Other implicit assumptions.
- Ground kinds use `top = ng.y > 0.5` (l.282) and waterK = top (l.456). There is no slope gate on water: a 30° grassy bank is still allowed to pond. Kinds 0/3 gate pool by smoothstep(0.75, 0.95, ng.y) (l.271).
- rfPlanarRadiance gates by smoothstep(0.7, 0.95, rfNG.y) (l.548). Slopes mirror fully up to about 18°.

==========================================================================================
(2) rfStreet / makeStreetLookup
==========================================================================================
Definition: noise.js:26-39, makeStreetLookup(level). It reads level.streets[] of {axis:'x'|'z', c, half}. An 'x' street runs along x at z=c with half-width half (the carriageway half-width, kerb line to centre).

It returns { js(x,z) -> {e,d,axis}, glsl }. glsl is a generated `void rfStreet(vec2 xz, out float e, out float d, out float axis)` with one unrolled line per street:
  dd = |coord - c|; ee = dd - half; if (ee < e) { e = ee; d = dd; axis = … }
The GLSL is injected at shader.js:85 via fragPars(street.glsl) (index.js:32-33). It is compiled into EVERY rf program, because `pars` is shared.

Return values:
- e: distance from the kerb line, negative on the roadway (min over streets, which is the union SDF).
- d: |distance from the centreline| of the same street (argmin).
- axis: 0 for an x street, 1 for a z street.

JS mirror: index.js:162 calls puddleRaw(x, z, street.js(x,z)) inside puddleAt.

How the kinds use these values:
- Kind 1/4 (asphalt / road paint), shader.js:286 and 327-345:
  - lane = |mod(sD,3.3) - 1.65|, the distance from the middle of a 3.3 m lane, with lane lines at d = 0, 3.3, 6.6.
  - trackZone = smoothstep(-2.3,-2.7,sE): only more than 2.3–2.7 m inside the kerb, so the TS parking lane is excluded.
  - Wheel tracks: track = exp(-((lane-0.8)/0.3)^2)*trackZone*noise. Each track is 0.8 m from the lane middle, and it gives darker (−16%), smoother (−0.08 rough), less normal (−30%) and glossier asphalt.
  - centre = exp(-(lane/0.3)^2)*trackZone: an oil drip line in the middle of each lane.
  - crownDry = max(exp(-(lane/0.42)^2), exp(-((lane-1.65)/0.42)^2))*trackZone*noise. The crown and the lane lines dry first (damp at l.476, gloss at l.477).
  - park = smoothstep(-2.35,-2.0,sE)*smoothstep(-0.25,-0.7,sE): oil blots in the parking strip.
  - gutz = smoothstep(-0.6,-0.04,sE)*step(sE,0): gutter silt (brown tint), +roughness, extraDamp (l.370).
  - Paint wear: −track*0.5 (l.387).
  - Puddles: rfPuddleRaw(xz,sE,sD) (l.91-97) adds gut*0.30 within 0.9 m of the kerb and rut*0.11 in the wheel tracks (e < -2.4).
- Kind 2 (sidewalk): kerbWear = smoothstep(0.75,0.05,sE)*step(0,sE). The 0.75 m strip by the kerb is 34% darker (l.415-416). It does not use d or axis.
- Kind 3 (kerb), shader.js:252-262: wy*smoothstep(0.06,0,|sE|) is the arris on the top face at the kerb line. sAx picks the joint run direction on top faces.
- Kind 5: rfStreet is called (l.286), but sE/sD are unused by the kind-5 branch (pf uses rfPuddleNoise at l.460).

With level.streets = [] (Brisbane, data/brisbane/index.js:163): rfStreet always returns e=1000, d=0, axis=0, and the GLSL function body is only the initialisation. Term by term:
| term | value | result |
| lane | |mod(0,3.3)-1.65| = 1.65 | constant |
| trackZone smoothstep(-2.3,-2.7,1000) | 0 in practice (reversed edges, edge0 > edge1, are undefined in the GLSL spec; drivers evaluate the formula, (1002.3/-0.4) clamped to 0) | wheel tracks OFF, lane-centre oil OFF, crownDry 0, paint-wear-by-track OFF |
| park = 1*smoothstep(-0.25,-0.7,1000) | 0 (reversed edges) | parking-strip oil OFF, so oil = 0 entirely |
| gutz = …*step(1000,0) | 0 | gutter silt OFF, gutter extraDamp OFF |
| rfPuddleRaw gut (e<0?) / rut (e<-2.4) | 0 / 0 | puddles = noise only. JS puddleRaw agrees (noise.js:57-60). |
| kind 2 kerbWear smoothstep(0.75,0.05,1000) | 0 | kerb-side pavement wear OFF |
| kind 3 top arris smoothstep(0.06,0,1000) | 0 | OFF (the side-face arris is ON everywhere, see A6) |
| kind 3 run on top faces | wp.x | axis-locked |
Still ON with no street field: cracks, alligator cracking, trench patches and seams, tar seals, two-scale scan blending, macro noise, and paint wear by stone height and noise.

Tracks, oil, gutter silt, crown and kerb wear are wetness-independent darkening and roughness. Brisbane's tod wetness is 0 at midday, 0.02 at sunset and 0.05 at night (tod.js:169-172), so these are exactly the features that would show on Brisbane's dry roads. That is the main reason to build the field.

A procedural port cannot scale to Brisbane: 2,770 roads with 15,569 segments (2,408 at grade). Unrolled code at that size cannot be compiled into every program. Hence the texture design in (3).

==========================================================================================
(3) DESIGN: GROUND-HEIGHT + STREET FIELD FROM DATA
==========================================================================================
The integration seam is makeStreetLookup(level) (noise.js:26) and its two call sites:
- index.js:32: `const street = makeStreetLookup(G.level); const pars = fragPars(street.glsl);`
- index.js:162: street.js in puddleAt.
Return { js, glsl, uniforms } where glsl still defines rfStreet(vec2, out e, out d, out axis) plus the new helpers. Put the new uniforms into `shared` (index.js:35), which is spread into every material's uniform set (index.js:107). Then the generated function can sample textures and nothing else in build() changes. Keep the procedural path when level.streets.length > 0 (Times Square), and use the texture path when level.streetField exists, or when level.kind === 'terrain'.

Extents and budget:
- Height field: x0=-1032, z0=-1864, nx=1181, nz=1809, cell 2 m, so x -1032..1328 and z -1864..1752 (2360 × 3616 m). Data: ground.json and ground.bin (Uint16, scale 0.01, base -4).
- Roads extend beyond it, to x -4162..1809 and z -2340..2922. Bound every bake to the field, or better to `playable`.
- 1 m mask: M.w×M.h ≈ 2360×3616 = 8.53 M cells (data/brisbane/index.js:38-39).
- Sampler units: the rf ground program binds 5 rf maps (alb, nor, arm, noise, feat), plus envMap, up to 4 sun cascades (render/index.js:143, default 3), shadowSpots spot shadows (lights.js:159), and tPlanar (off in Brisbane). That is about 10–13 of the 16 WebGL2 guarantees. Two more fragment samplers fit, but avoid a third. The height can be read in the VERTEX shader instead, which has its own 16-unit budget.

3a. Ground-height texture (tRfGround)
- Content: terrainY on its native 2 m grid, 1181×1809 = 2.14 M texels.
- Format, preferred: R32F, NearestFilter, 8.5 MB. Do manual bilinear with 4 texelFetch calls, so it works without OES_texture_float_linear (often missing on mobile). Use LinearFilter when renderer.extensions.has('OES_texture_float_linear').
- Format, alternative: RG8 holding the hi/lo bytes of the existing Uint16 cm values, NearestFilter plus manual bilinear (4.3 MB). This is exactly the ground.bin data.
- Do NOT use R16F: at 64–97 m the half-float step is 6.25 cm, too coarse for the 0.14 m gutter and the 0.085–0.15 m arris tests.
- Where to read it:
  - Vertex shader (preferred). In VERT_MAIN (shader.js:20-31) add `vRfGy = rfGroundY(vRfWp.xz)`. Vertex texture units are separate; this costs 4 fetches per vertex, and the error is linear between vertices. That is fine for draped ground, kerb quads (vertices at 6 m spacing, matching how they were built from Ty) and wall quads.
  - Fragment shader, for walls where a 50 m facade edge spans a hill: only kinds 0/3/6, and only where wy < 0.5.
- Uniforms: tRfGround, uRfGroundXf = vec4(x0, z0, 1/cell, 1/cell), uRfGroundN = ivec2(nx, nz), uRfGroundLift = vec2(road 0.02, walk 0.17) from meta.lift.
- Default for TS: a 1×1 texture holding 0. TS then keeps hG = wp.y - 0.15 and hR = wp.y exactly.
- GLSL changes:
  - Define `float rfHG = wp.y - (vRfGy + uRfGroundLift.y)` (the ground under the walls).
  - Define `float rfHR = wp.y - (vRfGy + uRfGroundLift.x)` (the road surface).
  - l.199: wp.y - 0.15 becomes rfHG.
  - l.180: wp.y becomes rfHG + 0.15.
  - l.237: wp.y - 0.15 becomes rfHG.
  - l.253: wp.y becomes rfHR.
  - l.255: wp.y becomes rfHR.
- Ledge bands (l.238), per building: add a vertex attribute `aRfFloor` = vec2(y0, floorPitch) on the merged facade buckets (buildings.js `quad()` pushes pos/nor; add a third array). Pass it through as a varying, then:
  `float fy = wp.y - vRfFloor.x; ledge = fy > F0 ? fract((fy - F0)/vRfFloor.y) : fy/F0;` with F0 = the first floor height (4.6 in TS, about 3.4–4.0 in Brisbane).
  - Without the attribute, use a define RF_FLOORS that falls back to the TS constants. A mesh without the attribute would read 0, so use a define rather than relying on that.
  - Since y0 and FLOOR are known per building in buildings.js, the bands then line up with the windows that file places at y0 + k*3.4.

3b. Street field texture (tRfStreet): kerb distance, lane coordinate, direction
- Bake extent: at minimum the field bounds; preferably `playable`. 1 m texels (a bilinear-filtered SDF of 1 m texels is exact for straight kerbs and only rounds corners).
- Size: 2360×3616 = 8.53 M texels. Both dimensions are under 4096, so it fits MAX_TEXTURE_SIZE on all WebGL2 devices.
- Format: RGBA16F, LinearFilter (half-float linear filtering is core in WebGL2), 8 bytes/texel = 68 MB.
- Cheaper options:
  - 2 m texels: 1180×1808 = 2.13 M texels, 17 MB. Only marginal for the 0.06 m arris and the 0.6 m gutter; corners are rounded.
  - A 2048² clipmap around the camera at 0.5 m (1 km window, 32 MB), rebaked from a CPU array as the camera moves.
  - Two RGBA8 textures with nonlinear encoding (17+17 MB at 1 m).
  - Recommendation: RGBA16F at 1 m bounded to `playable`, or 2 m as a first cut.
- Channels:
  - R = e, the signed distance (m) to the nearest kerb edge, negative on the carriageway, clamped ±30.
    - Bake it from the actual kerb segments L.surfaces.kerb (x0,z0,x1,z1 quads; the walk polygon boundary, ≤6 m pieces, build-map.mjs:246-256).
    - Take the sign from MASK: road (code 1) is negative.
    - Use exact point-segment distance with a 32 m grid acceleration (the same scheme as rgrid at data/brisbane/index.js:64-66). Junctions are unions, so do not compute centreline ± width/2.
    - Where no kerb is within reach (roads with no footpath), fall back to the carriageway-mask EDT.
    - Half precision at 30 m is 1.6 cm; near 0 it is sub-mm, which is good for the 0.04–0.6 m gutter and arris.
  - G = dLane, a lane-normalised centre distance, so the existing `mod(d,3.3)` formulas work unchanged. For the argmin road r (nearest centreline within reach, at_grade only, the same rule as nearestRoad, data/brisbane/index.js:66-78):
    - s = signed offset from the centreline, + to the left of travel; left = (uz,-ux) as at world/brisbane/index.js:118.
    - lanes_r = r.lanes || max(1, round(r.width/3.4)) (the same rule as the markings, world/brisbane/index.js:136).
    - pitch = r.width/lanes_r.
    - dLane = (s + r.width/2) * 3.3/pitch.
    - This puts a lane boundary at every multiple of 3.3 from the left kerb. It is correct for one-way roads with odd lane counts and non-3.3 m lanes, where raw |d| is wrong. For two-way roads with even lanes it coincides with the TS |d| convention. The wheel-track Gaussians (0.3 m) scale by about ±10%, which is acceptable.
    - Do not take abs: the shader already takes mod and abs.
  - B, A = road direction as a doubled angle (cos 2θ, sin 2θ), θ = atan2(dx,dz) of the argmin segment. Axial data then filters without sign flips. Recover dir = normalize(vec2(cos θ, sin θ)) with θ = 0.5*atan(A,B). If left/right asymmetry is ever needed (left-hand traffic: oil and tracks are symmetric, so it is not needed now), store a sign bit in a separate RGBA8.
- Optional second texture tRfStreet2, RGBA8 at the same resolution (34 MB; or fold it into the free half of a 2 m texture):
  - R = trackZone threshold. TS used e < -2.3 because of 2.4 m parking lanes. Brisbane CBD roads mostly have no kerbside parking; residential streets do. Bake per road (for example 0 for trunk/primary/busway, 2.3 for residential), or use a define RF_TRACK_E = -0.4.
  - G = "pondable": 1 - smoothstep over slope from the height field gradient, e.g. ponding allowed below a 3% grade and gone by 8%. This is baked so that the CPU twin and the shader agree exactly. Do not use interpolated ng.y.
  - B = surface code (road / walk / path / ballast) for twin dispatch.
- New GLSL, replacing the generated body (same signature, so l.252 and l.286 keep working):
  uniform sampler2D tRfStreet; uniform vec4 uRfStreetXf; // x0, z0, 1/w_m, 1/h_m
  vec2 rfStreetDir;  // global, like rfAlb
  void rfStreet(vec2 xz, out float e, out float d, out float axis) {
    vec2 uv = (xz - uRfStreetXf.xy) * uRfStreetXf.zw;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) { e = 1000.0; d = 0.0; axis = 0.0; rfStreetDir = vec2(1.0, 0.0); return; }
    vec4 s = textureLod(tRfStreet, uv, 0.0);   // lod 0: the field must not be mip-blended across a kerb
    e = s.r; d = s.g;
    float th = 0.5 * atan(s.a, s.b); rfStreetDir = vec2(sin(th), cos(th));   // (heading convention (sin h, cos h))
    axis = abs(rfStreetDir.x) > abs(rfStreetDir.y) ? 0.0 : 1.0;   // kept for compatibility
  }
- Shader edits that use the direction:
  - l.259, kerb top: run = dot(wp.xz, rfStreetDir). Side faces: run = dot(wp.xz, ht).
  - l.405, slabs: sl = vec2(dot(xz,dir), dot(xz,perp))/1.5, with the jdir and nt rotation back to world.
  - l.346-347 and l.389: rotate the feature lookup so patches and cracks follow the street.
  - l.283/286: gate rfStreet on `top` (B3).
  - l.328: trackZone threshold from the uniform, define or channel.
  - l.468: water *= pondable.
- JS twins:
  - Keep a Float32Array copy of the same baked data (or the half floats decoded) and implement js(x,z) with the same bilinear sampling and the same clamp. puddleRaw (noise.js:55) is then unchanged, because it only uses e and d. Add pondable as a multiplier in puddleAt (index.js:163).
  - sidewalkRaw (noise.js:49) needs the rotated slab frame, so give it (x, z, dir) and rotate exactly as the shader does.
  - Fix the existing twin mismatch in puddleAt (index.js:161-162): surfaces drawn with kind 5 (Brisbane 'path' = alley_concrete, grass, lot, gravel) use rfPuddleNoise(xz*1.3+(7,90))+0.02 in the shader (l.460, l.452), but the JS falls through to puddleRaw. Add a kind-5 branch keyed on surfaceAt ('path', 'grass', 'lot', 'ballast').
  - Bit-exactness: the hash and vnoise are integer-exact twins. The baked field is read through float textures, so for the JS to agree to about 1e-3 it must use the same bilinear formula and the same half-float quantisation (round through THREE.DataUtils.toHalfFloat/fromHalfFloat when baking).
- Bake cost and location:
  - Offline in tools/brisbane/build-map.mjs, as a new street.bin of int16 cm values, is preferable: deterministic, and no boot cost.
  - At boot in JS: 8.5 M texels, each with grid-accelerated nearest-segment queries over about 10–20 candidates. Expect 1–3 s on the main thread; use a worker.
  - Upload: THREE.DataTexture(Uint16Array, w, h, RGBAFormat, HalfFloatType); minFilter = magFilter = LinearFilter; generateMipmaps = false; wrap = ClampToEdge.

3c. Vertex-attribute alternative for the draped ground (no textures)
world/brisbane/index.js builds the road/walk triangles itself (l.94-100). A per-vertex attribute aRfStreet(e, dLane, dir) could be computed there, at vertex density (8 m pieces from build-map), but e varies nonlinearly across a piece and the gutter is 0.6 m wide, so this is too coarse unless the road is subdivided. It is also useless for the kerb faces and for puddleAt. Prefer the texture. The attribute approach is good only for aRfFloor (3a).

==========================================================================================
(4) WETNESS, PUDDLES, PLANAR MIRROR, AND SLOPES
==========================================================================================
Data flow:
- uWetness is a shared uniform (index.js:30,35). It is set by tod (index.js:176-177, p.wetness) and raised by rain (fx/rain.js:170).
- wet = uWetness*uRfP3.w, where def.wet is 0 for asphalt_dry (shader.js:141).
- Ground puddles (shader.js:456-516):
  - pf = rfPuddleRaw / sidewalk / kind5 noise.
  - level = mix(0.86, 0.60, wet); pd = (pf-level)/0.10.
  - water = smoothstep(-0.35, 0.75, pd - (hn-0.5)*relief)², times waterK (top faces) and step(0.001, wet).
  - sat, damp, rim (meniscus darkening), roughness to 0.022, and a flattened normal.
  - The waterline lip bends the normal using a screen-space gradient of pd (l.493-498), plus a time-varying wind ripple (l.500-504).
  - Outputs: rfWater, rfRoughM (the mirror roughness, separate from the lighting roughness), rfFilmK (the water film on the stone), and rfSpecK.
  - Water F0 = 0.02 is injected after lights_physical_fragment (l.644).
- CPU: puddleAt(x,z) = clamp((raw - puddleLevel(wet))/PUDDLE_SPAN) (index.js:159-164; noise.js:43-44). Used by fx splashes (fx/index.js:343,553), audio (audio/index.js:172-224), props (props/index.js:252), the rain ring placement (rain.js:100-111) and weather rings (weather.js:159).

Planar mirror:
- The materials get RF_PLANAR only if `planar` is set (index.js:34,92): G.render.planar.uniforms must exist.
- For Brisbane, main.js:93 sets G.quality.planar = 0 for kind 'terrain'. render/index.js:194-197 then disables it and returns `planar: null` (l.413). So RF_PLANAR is not defined and rfPlanarRadiance (shader.js:544-626) is not compiled.
- As a result, wet Brisbane ground falls back to standard IBL (the env map) for indirect specular. rfFilmSpec, the extra film reflection added at l.651, is also gone, so a damp road looks only darker and glossier, with no streaks of lamps.
- markPass (index.js:41) is also null, so uRfLow stays 0. That is harmless.

Rain rings: installRainRipples (wetground.js:108-131) patches the cached shared materials by name: ['asphalt_wet', 'sidewalk_concrete', 'curb', 'alley_concrete', 'road_paint_white', 'road_paint_yellow'], via G.mats.get(n). Brisbane gets no rain rings, for two reasons:
- (a) its road is 'asphalt_sun', which is not in the list;
- (b) world/brisbane/index.js:21 `own()` clones the materials. clone() (index.js:123-128) calls build(), which creates fresh, unpatched materials, and the brisbane module runs before fx. The paint material is get('road_paint_white', {color}), a different cache key, so it is not patched either.
Fix: patch by userData.rfKind across all live rf materials (keep a registry in build()), or have build() consult a list of registered compile hooks so clones inherit them.

Slopes: what to do.
- Water ponding: add the baked slope gate (3b, G channel of tRfStreet2) to both the shader (l.468 water, and sat at l.469) and puddleAt. Keep damp and the film on slopes; only remove standing water. Optionally add downhill streaking of the film by modulating the dry/damp noise along the gradient (∇terrainY from the height texture).
- Gutter on a hill: water runs along the gutter, so ponding there should only happen at low points. Pondable × gutter gives that for free if pondable uses the longitudinal grade.
- Mirror option 1, a generalised planar mirror: fit a plane per frame to the ground under the camera (terrainY sampled within about 40 m, least squares). Mirror about that plane (normal n, offset c) instead of y=0: planar.js l.27-29 (normal and coplanar point), l.79 (camera above the plane) and l.82-86 (reflect the camera about the plane, not by negating y). Add a uniform uPlanarPlane (vec4) and replace shader.js:554 `lp.y -= max(vRfWp.y,0)*0.5` with `float h = dot(vec4(vRfWp,1), uPlanarPlane); lp -= uPlanarPlane.xyz * max(h,0.0)*0.5;`, and fade the mirror term k by |h| (for example to 0 by 1.5 m off the plane) so that hillsides away from the plane fall back to IBL. Also fix the runoffTopY<=0.45 cull (planar.js:68), which would then need the height above the plane. Cost: a second scene render, which TS measured at 2.3 ms of 7.8 ms of geometry (planar.js:32-33). Brisbane's geometry is larger, and its wetness is ≤0.05 except under rain, so the benefit is near zero most of the time. Gate it on uWetness > 0.3 or on rain.
- Mirror option 2, screen-space reflection on ground kinds: slope-agnostic, but a new post pass. Not present in the repo.
- Recommendation: keep the mirror off on Brisbane by default. Build it only when rain is a feature of the level.

==========================================================================================
(5) MATERIAL CREATION, CACHE KEYS, CLONES, COLOUR, VARIANT COST
==========================================================================================
- G.mats.get(name, opts) (index.js:139-146):
  - An unknown name warns and falls back to 'concrete_panel'.
  - Cache key = name + ('|' + hex of opts.color) + ('|o' if opts.object). Only color and object take part; any other opts are ignored for keying.
  - It builds on a miss.
- build(name, opts) (index.js:78-130):
  - def.emissive leads to api.emissive(color, intensity), cached by hex:intensity (index.js:149-157).
  - Otherwise: MeshPhysicalMaterial if def.physical (glass), else MeshStandardMaterial with color 0xffffff, roughness 1, metalness 0.
  - defines: RF_KIND; RF_TERMINAL_X/Z (kinds 1/4, TS only); RF_PLANAR (+RF_MIRROR_JITTER) for ground kinds 1/2/4/5 and kerb 3 when the mirror exists; RF_SPECAA* for ground kinds (from ?specaa); RF_OBJECT; RF_GLASS_T (def.see: transparent, premultiplied custom blending, no depth write).
  - def.offset gives polygonOffset -2/-4 (road paint).
  - Per-material uniforms u = {...shared (by reference: tRfNoise, tRfFeat, uWetness, uTime, uRfLow, uRfMip, uRfCeil and the planar uniforms), tRfAlb/Nor/Arm (set textures, shared objects), uRfScale, uRfTint, uRfTint2, uRfP0..P3}.
  - onBeforeCompile assigns u and patches the shader with the shared `pars`.
  - customProgramCacheKey = () => 'rf1'.
- Colour option (tintFor, index.js:65-77):
  - Procedural sets: the tint is the colour itself.
  - Scans with opts.color, when the def has no paint layer: tint = color / the scan's average colour (measured at load, averageColor, index.js:19-27), so the scan reads as that colour.
  - Defs with `recolor` and no override: partial pull toward def.color.
  - def.paint or kind 4: opts.color goes to uRfTint2, the paint colour (index.js:103). For kind 4 the base tint ignores opts.color.
  - The tint is clamped to 0..6.
  - Note: averageColor needs the scan loaded. If a scan has not loaded within 20 s (index.js:59) its avg stays 0.2 grey, and recolouring is wrong for that set.
- Clones (index.js:121-128): clone() is overridden to call build(name, opts) again (a fresh uniform set, NOT cached), then copy side, transparent, opacity, depthWrite/Test, alphaTest, visible, polygonOffset*, shadowSide, colorWrite, envMapIntensity, flatShading and color. Anything patched onto the original afterwards (installRainRipples, onBeforeRender) is not carried over, and the clone does not appear in `cache`. Brisbane clones road, walk, path, ballast and kerb (world/brisbane/index.js:21,84-86).
- Program sharing, verified in node_modules/three/src/renderers/webgl/WebGLPrograms.js:411-436: the program key = shader ID + every define name/value + the standard parameters + customProgramCacheKey. Since 'rf1' is constant, all rf materials with identical defines and standard parameters (physical vs standard, transparent, side, instancing, fog, shadows, and so on) share one compiled program. Colour variants and clones cost no new compiles. onBeforeCompile runs per material during getProgram, so each keeps its own uniforms.
- Cost of many variants:
  - Distinct programs come only from (RF_KIND × RF_OBJECT × RF_GLASS_T × physical/standard × side × instancing × wgrip), so they are bounded at a few dozen.
  - Per variant there is a JS material, about 10 uniform objects, and one THREE.Vector3/Vector4 each.
  - The real runtime cost is draw calls: every distinct material breaks merging. buildings.js already buckets by (256 m tile × material key) (buildings.js:22-23), so N colours × tiles = N×tiles draws. Brisbane uses 7 RENDER × stucco plus 7 PAINT × wood_painted plus brick, stone, concrete and galv, roughly 20 wall materials × about 200 tiles.
  - Uniform upload per draw: about 4 vec4, 2 vec3, a float and the sampler bindings. Texture switches are minimal because the sets are shared.
  - To cut draws, move colour to a vertex attribute (a per-vertex tint multiplied in at map_fragment). That would need a new define, RF_VCOLOR, and a change in shader.js:170/319.
  - Adding the street and ground textures to `shared` costs nothing per material.
- Other API: objectSpace(mat) (index.js:167-170) returns get(name, {...opts, object:true}) (RF_OBJECT: maps in object space via vRfOp, vRfO2W). puddleAt; uniforms; update(dt) advances uTime; sets and defs are exposed.

==========================================================================================
(6) TEXTURE SETS AND LOADING
==========================================================================================
Scanned sets (defs.js:200-217; each has alb sRGB, nor, arm), from /assets/materials/<id>/:
| set | source id | colour/normal res | arm res |
| asphalt | asphalt_02 | 2k | 2k |
| sidewalk | brushed_concrete | 2k | 2k |
| brick_red | red_brick_03 | 1k | 1k |
| brick_mixed | brick_wall_001 ('diffuse') | 1k | 1k |
| brick_tan | brown_brick_02 | 1k | 1k |
| limestone | sandstone_blocks_08 | 2k | 1k |
| concrete | concrete_wall_008 | 2k | 1k |
| concrete_floor | concrete_floor_02 | 2k | 1k |
| plaster | painted_plaster_wall | 2k | 1k |
| rust | rusty_metal_04 | 1k | 1k |
| planks | weathered_brown_planks | 1k | 1k |
| plywood | plywood | 1k | 1k |
| bark | bark_brown_02 | 1k | 1k |
| grass | sparse_grass (Brisbane) | 1k | 1k |
| steel | ambientCG Metal009 1K (Color, NormalGL, Roughness; roughOnly) | 1k | 1k |
That is 15 sets, 45 image files.

Procedural sets (noise.js:196-241, makeProcSets, built synchronously on the CPU at create()):
- grain 256, brushed 256, weave 256, tile 512, speckle 256, and flat (1×1).
- Shared generated textures: tRfNoise, 256² RGBA (makeNoiseTexture, noise.js:106); tRfFeat, 512² RGBA crack and patch distance field (makeFeatureTexture, noise.js:122).

Loading is EAGER and blocking:
- create() requests every SETS entry up front through G.assets.texture (index.js:48-54). That is a THREE.TextureLoader with a URL+opts cache (core/assets.js:14-25); it returns at once and fills in later.
- It then polls every 25 ms until all 45 images have width > 0, or 20 s pass (index.js:57-59), before handing out any material. Then it measures average colours (index.js:60).
- This happens regardless of level: Brisbane loads TS-only sets and TS loads 'grass'.
- Anisotropy: 16 for alb/nor (capped by the GPU), 4 for arm. The procedural ones use 2.
- assets.json is the download manifest for the fetch tooling; it is not read at runtime.
- Making it lazy would need build() to create textures per set on first use, with the avg colour computed on load and the tint uniform updated when the image arrives (tintFor currently runs once at build).

==========================================================================================
SUMMARY: WHAT A REUSE ADAPTER MUST SUPPLY
==========================================================================================
1. level.streetField = { x0, z0, w, h, res, data: Uint16 half RGBA (e, dLane, cos2θ, sin2θ) } and optionally field2 (trackE, pondable, code), baked from L.surfaces.kerb, MASK, L.roads (width, lanes, oneway) and the terrain gradient. makeStreetLookup returns { js, glsl, uniforms } and the uniforms go into `shared`.
2. level.groundField from the existing ground.bin as R32F or RG8, read in VERT_MAIN into vRfGy, with uRfGroundLift from meta.lift. The TS default is a 1×1 zero texture.
3. A per-vertex aRfFloor (y0, 3.4) on the building facade buckets, plus an RF_FLOORS define.
4. Shader edits:
   - Heights: l.180, 199, 237-240, 253, 255.
   - Directions: l.146 (uvS), 259 (run), 283-286 (gate rfStreet on top), 405-442 (rotated slabs), 346-347/389 (rotated features), 505 (orthogonalised tangents).
   - Parameters: 328/337/95 (trackZone threshold), 468-469 (pondable).
5. JS twin updates: puddleRaw unchanged (it gets e, d from the field), sidewalkRaw rotated, a kind-5 branch and the pondable factor in puddleAt.
6. A rain-ripple registry so that the clones and asphalt_sun are patched.
7. Planar stays off. If it is ever wanted: a fitted plane, uPlanarPlane, shader.js:554, and planar.js:27-29/68/79/82-86.

Separately, the kerb arris bug (A6) is visible now: every Brisbane kerb face is fully scuffed. The smallest fix is rfHR on kerbs, or a temporary per-material uniform offset of the base y.