BRISBANE STREET FURNITURE AND PROPS REUSE: INVESTIGATION REPORT (read-only; no files edited)
Repo: /home/user/gta-grammar-streets. All paths below are relative to src/ unless they start with tools/ or public/. Line numbers were checked per file.

======================================================================
0. HEADLINE FINDINGS (these shape the adapter design)
======================================================================
A. The OSM furniture data exists but never reaches the game. tools/brisbane/cache/osm.json holds 10,148 tagged nodes, but tools/brisbane/build-map.mjs:321 exports only natural=tree. Available counts:
   - highway=traffic_signals 581 (534 sit on road nodes; traffic_signals:direction forward 442, backward 133)
   - highway=crossing 1398 (crossing=traffic_signals 657, unmarked 454, uncontrolled 72, zebra 8, marked 4)
   - highway=give_way 204 and highway=stop 104 (292 of these 308 sit on road nodes)
   - highway=street_lamp 234
   - highway=bus_stop 319 (tags include shelter, bench, bin, lit, name, ref, route_ref)
   - amenity=bench 649, waste_basket 267, bicycle_parking 157, drinking_water 221, telephone 75, post_box 43, recycling 124, bbq 29
   - barrier=bollard 102, barrier=kerb 1389
   There are NO power=line or power=minor_line ways (power ways are only substation 11, generator 39, cable 3, transformer 3). Overhead wires therefore have to be synthesised.
B. Signals in OSM are per-approach stop-line nodes, not junction nodes. Only 2 of the 581 signal nodes are on a junction node of degree 3 or more. Junction control must be found by clustering signal nodes to the nearest junction cluster along the road. 1,762 of the 2,770 roads are one-way, so dual carriageways produce several junction nodes per real intersection. Junction node degrees: 1121 three-arm, 239 four-arm, 27 five-arm, 3 six-arm, 1 seven-arm. road.nodes[k] matches road.pts[k] for all 2,408 at-grade roads.
C. The kerb lines already exist as ordered edges. L.surfaces.kerb is written by build-map.mjs:247-256 kerbs(walk) as [x0,z0,x1,z1] per edge (68,124 edges).
   - 32,922 edges (157 km) are true road-to-footpath kerbs: mask is road at +0.7n and walk at -0.7n, where n = (dz,-dx)/len. This n points to the road in 32,918 of the 32,922.
   - 29,923 edges are walk-to-nothing (the building or back edge).
   - 67,092 of the 68,124 edges chain end-to-start with the next edge, so the edges can be walked as polylines.
   These edges, not the 1 m mask, should define kerb runs. The mask is good only for validation, because furniture insets are 0.42 to 1.35 m.
D. Heights: terrainY is not the drawn surface. world/brisbane/index.js:93-100 drapes each surface vertex at Ty+lift, so a surface is linear between its vertices. Triangles are about 8 m (8 m pieces, build-map.mjs:216-243). Measured |linear − Ty| at triangle centroids:
   - road: p50 1.9 cm, p99 38 cm, max 1.03 m
   - walk: p50 1.4 cm, p99 55 cm
   Street decals use lifts of 3.5 to 6 mm (wear.js:8 Y=0.0035, markings.js:18 Y=0.006, ironwork.js:7 YR=0.005). Decals placed at Ty+lift would sink or float about half the time. The adapter needs surfY(kind,x,z) that finds the draped triangle and uses its plane.
E. Slopes: road segment grade p50 4.4%, p90 13.8%, p99 34.8%. Cross-fall across road plus footpath p90 9.8%. Terrain y reaches about 91 m on roads. All placement code is yaw-only on a constant y.
F. Colliders filter on absolute y. core/collision.js:93 defaults y0 0, y1 4, and :156 skips a circle when c.y1 <= y+0.25. Every street collider passes y0:0 (lamps.js:72 y1 9, signals.js:113, signs.js:25 y1 3). Props use (CH, CH+h). On a hill at y=60 none of them would block anything. The adapter must offset y0/y1 by the base y.
G. Light category: main.js:219 sets G.render.lightState.cat = module name. Lights built inside the 'brisbane' module get cat 'brisbane'. render/lights.js:187 gives a category with no gain a gain of 1. The midday gains in data/tod.js:91 are { street:0, buildings:0, props:0, vehicle:0.12 }, so Brisbane lamps would burn at midday. Set lightState.cat to 'street' or 'props' while building, or pass cat explicitly. luminaire() (lamps.js:13) passes no cat.
H. LOD: makeLod runs once at main.js:104 from G.level.cells and is on only when cells.length > 1 (lod.js:14). Brisbane sets cells: [] (data/brisbane/index.js:163), so every G.lod call is a no-op today. Cells must be in the level data at boot.
I. Brisbane already reuses props code: world/brisbane/index.js:9-10 imports makeFoliage (with season 'summer', props/atlas.js:356) and makeTree, and instances 5,969 trees (:198-227).
J. Other y=0 and NYC assumptions outside the two modules that affect Brisbane:
   - fx/weather.js:90-99: with no G.street it puts steam vents at fixed Times Square coordinates at y=0.01, which is what happens in Brisbane now. With G.street.manholes it still forces y 0.01 and floorY 0.
   - street/wear.js:27 makeWaterFilm samples the planar mirror at y=0.
   - props/steamstacks.js:67-69 is a safe no-op for an unknown level id.
   - level.driveSide 'left' (data/brisbane/index.js:156) is read by nothing.

======================================================================
1. INVENTORY: EVERY STREET FURNITURE AND PROP TYPE, ITS BUILDER AND ITS PLACEMENT
======================================================================
STREET MODULE: world/street/index.js create(G), lines 17-117.
Order: buildGround → markings → kerb paint → lamps → signals → ped lamps → signs → tree pits → ironwork → wear (index.js:51-65).
Everything is appended into Bufs (one buffer per material, geom.js:84), made into one mesh per material (index.js:76-86), then split by LOD (index.js:91).

1.1 Ground (Brisbane has its own surfaces, but this kerb is better than Brisbane's)
  - buildGround(G,B,L), street/ground.js:5.
    - Roads are rectY strips at y=0 between cross streets.
    - Kerb plus sidewalk are built per block chain station. The kerb profile has 5 vertices k0..k4: face from y=-0.08 to h-r, a rounded lip, and a top falling to hb. The sidewalk runs from the kerb at BAND 1.45 m to the building line, at height H.
    - Road-level fillets sit at corners; paved plazas use '@plaza'.
    - Alleys are a dished gridSurface; alleyY is at ground.js:84 with RAMP 1.7 and DISH tables at :82-83.
    - Brisbane's kerb is a flat vertical quad per edge (world/brisbane/index.js:102-109) with no rounded lip and no ramps.
  - Layout: buildLayout(level), street/layout.js:14. Constants R_CORNER 3, KERB_W .16, BAND 1.45, CW_IN 1.5, CW_OUT 4.5 (:4-7).
    - Builds per block a chain {elems: line|arc, total, closed, ramps, evalAt(s), lipAt(s), stations}.
    - Also builds L.corners [{block, inter, q, c, d, o, sx, sz, streetA, streetB, inner}] and L.aprons.
    - Ramps: ped ramps hw .9, fl .55, lip .012 at both ends of every corner arc (:66-67); alley aprons hw a.half+.35 (:54).
  - Helpers:
    - kerbRuns(level, street, margin) at :122 gives free spans between cross streets.
    - distToRobberPath at :132.
    - inShotLine(level,x,z) at :145.
    - alleyMouths(level, street, side) at :159, for axis 'x' streets only.

1.2 Road markings (street/markings.js)
  - paintStrip(buf, ax,az,bx,bz, w, wear, cell, y=Y) at :21: a ribbon at one constant y. vnoise and hash2 are at :6-16. onStreet(s,t,o) at :42. travelSign(s,o) at :45 (right-hand traffic; see 4.1).
  - buildMarkings(G,B,L) at :105, per street and per kerbRun:
    - double yellow centre line at offsets ±.115 (:117)
    - white lane dashes, 3 m on a 9 m pitch (:120-124)
    - parking edge line and bay ticks every 6.2 m (:126-147)
    - continental crosswalk bars .4 m on a .95 m pitch, from CW_IN to CW_OUT (:156-170)
    - stop bar .3 m at CW_OUT+.85 (:172-181)
    - turn arrows on major streets only (:182-188); arrow() at :47
    - Returns {crossings:[{street,t0,t1,end}], stops:[{street,t,sign,lanes}]}.
  - buildKerbPaint(G,B,L) at :72: yellow paint on the kerb face beside ramps and aprons (NYC no-standing). Uses chain.evalAt and lipAt.

1.3 Street lamps (street/lamps.js; LAMP_COLOR 0xffb469 at :8)
  - luminaire(ctx, px,pz, y0, dx,dz, reach, rise=.75) at :13:
    - curved arm (tubeAlong), brace, cobra head (sphereLo), lens on '@lamp_lens'
    - G.render.addLight spot: intensity 560, distance 32, angle 1.2, penumbra .9, halo 1.5 (:28-31)
    - pushes {x,y,z,light,kind:'street',pole} to ctx.lamps
    - Direction (dx,dz) can be any unit vector and y0 is absolute, so it is directly reusable.
  - buildLamps(ctx) at :37, cobra poles:
    - Per street, per kerbRun: n = round((b-a)/27)+1, sides alternate (:45-49).
    - Avoids the robber path and shot lines, with fallback tries (:52-59), and alley mouths (:60).
    - Pole at s.half+.62 from the centre line (:61-63). Arm points over the road, using the axis to choose (dx,dz) (:63).
    - Parts (:65-69): flange, transformer base taper, access door, shaft taper .118→.068 × 7.35, cap. Then luminaire at H+7.95 with reach 2.65 (:70).
    - poles.push({x,z,r,street,t,side}) (:71). Collider y0 0, y1 9 (:72).
  - Alley wall packs (:77-95) need level.alleys and building walls.
  - buildPedLamps(ctx, taken) at :100: post-top lanterns on the major street only, every 19 m at side*(half+.45). Point light 110, distance 14 (:126).

1.4 Traffic signals: buildSignals(ctx), street/signals.js:33
  - Per intersection it makes a signal record S (:42-50) with:
    {id, terminal, x, z, halfX, halfZ, ew, ns, walkEW, walkNS, offset, masts, lenses, glows, poles, stateFor(axis)}
  - Closures (NOT exported):
    - visorGeo() at :20
    - head(S, axis, x,y,z, fx,fz) at :54: 3-section housing, backplate, yellow retroreflective border, visors, LED lens discs on '@signal_lights' recorded as {start,count,kind:'veh',axis,lamp}, and a glow spot (cat 'signal') (:74).
    - pedHead(S, axis, x,y,z, fx,fz) at :77: box, hood and two side fins, plus 'hand' and 'walk' planes.
  - Per corner (L.corners, :90-232):
    - Pole position on the corner bisector at R_CORNER-.78 (:92-93).
    - ew = sx*sz > 0 picks which street's traffic the mast serves (:95). Arm and face are axis vectors (:96).
    - Served lanes via travelSign (:99). Arm length = farthest lane + .55 (:101-102). Tall poles 8.9 m with a luminaire, others 6.75 m (:103-104).
    - Pole parts (:108-112). Collider (:113).
    - Flyers and tape ghosts wrapped on the pole (:118-131).
    - Mast arm tube with a rising profile ya(u) (:134-140).
    - Terminal (Port Authority) special heads (:143-156).
    - Heads over each lane (:158-168). Post-mounted head (:170-173).
    - Ped heads for the 2 crosswalks plus push button and plaque (:176-187).
    - Overhead street-name panel naming the cross street (:190-196).
    - Two blades on the pole (:198-205).
    - NO TURN ON RED plate on ew masts (:207-212).
    - Luminaire on tall poles (:214).
    - Coloured wash point light, cat 'signal', intensity 20, distance 15 (:217).
    - Cabinet code is disabled (`if (false…)`, :222); props F.cabinet stands in.
  - Timing (:235-277): CYCLE = 20+3.5+2+19+3.5+2 = 50 s (:11-12). WALK_CLEAR 8 (:13). stateAt (:238-246). apply() rewrites lens vertex colours and glow colour and y (:247-264). Updater (:265-277).

1.5 Regulation signs on posts: buildSigns(ctx), street/signs.js:6
  - post(x,z, faceX,faceZ, kinds, lean) at :12: square galvanised post 2.75 m (+.35 if two plates), aluminium back plus '@signs' plane per plate. Collider at :25 (y0 0, y1 3). Pushes to ctx.taken.
  - Placement (:29-56): per street, per side, per kerbRun, every ~23 m (:36-37) at side*(half+.42).
    - Nudged off ctx.taken (:43) and alley mouths (:40). Turned 0.45 rad toward the road (:45-47). Skips robber path and shots (:48-49).
    - First and last post of a street gets the 'speed' sign; otherwise one or two of the parking kinds two_hour, cleaning, no_standing, loading (:10, :51).

1.6 Ironwork: buildIronwork(ctx), street/ironwork.js:8 (returns {manholes, drains})
  - ring() tar seal at :14. manhole(x,z,kind) at :23: disc24 iron with uv manhole_a or _b at y YR .005.
  - Manholes: 1 or 2 per intersection (:30-33); along lanes every 26-46 m (:34-42).
  - Storm drains (:44-69): 3.1 m either side of every corner arc, from chain.evalAt (arbitrary normal). Gutter grate 0.9×0.5 m at YR, a '@void' kerb inlet slot at y .012-.1, and a cast_iron hood at .1-.135.
  - Tactile pads on ped ramps (:71-88), from chain.lipAt and BAND.
  - Sidewalk utility covers every 7-17 m (:90-106): valve disc, cover_small rect, vault rect. Uses rectO with axis-aligned directions.
  - buildTreePits(ctx) at :111. pit(x,z) at :115:
    - Square 1.5 m grate with a .33 m hole, axis-aligned in world space (:130-134). Soil disc. Pushes {x,y:H,z,size,hole} to ctx.treePits.
    - Placement (:139-156): only on the major street and ids 'fourth', 'alder', 'cask', every 14.5 or 21 m, at side*(half+1.22).

1.7 Wear decals: buildWear(ctx), street/wear.js:67
  - ribbon(buf, pts, wf, yf) at :39 and blob(buf, x,z, rx,rz, rot, rgb, alpha, yf, seed) at :52. Both take a height function yf, but they are module-private.
  - Contents:
    - sealed cracks along the street (:76-84) and across it (:86-91)
    - utility-cut patches (:93-107)
    - oil stains in parking lanes (:109-116)
    - gutter silt along the chains (:120-131)
    - tyre tracks over alley aprons (:134-151)
    - gum and spills on sidewalks (:154-186)
    - wet leaves in gutters, at drains, at tree pits and on the road (:189-220)
    - alley drain line, patches, standing water, grates (:223-268)
  - makeWaterFilm at :12 assumes the mirror plane at y=0 (:27).

1.8 Atlases
  - Street atlas: makeAtlas(G), street/atlas.js:8, 2048² canvas.
    - Street-name panels, white on green 0d5a38, are made per level.streets at rows of y = i*160 (:17-32). That fits at most 12 names. Brisbane has 354 distinct at-grade named roads.
    - Parking signs (:35-61) and hand/walk symbols (:65-84).
    - LED lens (:86-95), white (:98).
    - SPEED LIMIT 25 (:100-105), NO TURN ON RED (:107-112), PUSH BUTTON TO CROSS plaque (:114-120).
    - Flyers and ghost (:123-149).
  - Iron atlas: makeIronAtlas, street/iron_atlas.js:36. manhole_a 'SEWER' and manhole_b 'WATER' (:95-96), grate :108, cover_small :117, valve :125, vault :138, tree_grate :158, tactile :176. makeLeafAtlas at :12.

PROPS MODULE: world/props/index.js create(G), lines 17-311. Context is props/context.js:18 makeContext.

1.9 Furniture kit F: makeFurniture, props/furniture.js:14. Every piece is a Parts facing local +Z with its origin on the ground.
  - hydrant :20 (NYC style), bin :41 (NYC wire litter basket, very detailed: overfill, decals), paperBox :105, postBox :116 (US blue), meter :127, payStation :138, bikeRack :148, bike :156, bench :180, bollard :193 (cast iron), cabinet :200 (signal controller), busShelter :220 (4.4 m, lit advert, stop flag 'busstop' region), planter :244, cafeBarrier :258, aFrame :267, cone :289, newspapers :298, treePit :311.
1.10 Clutter kit K: makeClutterKit, props/clutter.js:17
  - cable(a,b,sag,r,n,sides,mat) at :10; banner :25; poleSign :32; utilityPole(withTransformer) :40 (wooden 10.4 m, crossarms, insulators listed in P.wires, comms bundle P.comms, transformer); shed :66 (NYC sidewalk shed); cart :104 (hot-dog cart); bagPile :140; crateStack :152.
1.11 Alley kit A: makeAlleyKit, props/alley.js:8
  - dumpster :19, pallet :42, palletStack :49, crate :55, cardboardPile :71, cardboardBox :80, trolley :88, gate :123, ventGrate :143, steamStack :149, cable :159, sub.{trashbag, metal_trash_can, old_tyre, wooden_crate_02, barrel_03} :166.
1.12 Closure kit C: makeClosureKit, props/closure.js:9
  - jersey :17, water :26, barricade(sign,rails) :37, truck :83, skip :110, arrowBoard :124.
1.13 Trees and models
  - makeTree(rng, foliage, opts), props/tree.js:8.
  - Scanned models: props/models.js IDS :5 (trashbag, utility_box_01, wooden_crate_02, old_tyre, barrel_03, cement_bag, metal_trash_can); loadModels :7; buildInstances :29.
1.14 Instanced small stuff (context.js)
  - leafDrift :58, scrap :64, can :65, beacon :51, light :55, tree :66.
  - Built in finish() :72-129: leaves InstancedMesh :78-91, scraps :93-111, cans :112-118, beacons :120-126 (recoloured per frame in update() :132-144).
1.15 Set pieces: props/place.js
  - frame(ox,oz,h) at :8: a local frame where p(lx,lz) maps to world.
  - addClosure(ctx, r, fr, half, sw, yAt, variant) at :22. It does use yAt.
  - alleyCluster at :67. addTree(ctx, r, i, x,y,z, gutter, kerbDist, pit) at :107. addWorksArea at :120.
1.16 Steam stacks: props/steamstacks.js (Con Ed). A no-op for Brisbane (:67-69).

Props placement (props/index.js)
  - avoid list (:22-25) from G.street lamps, signals and poles, plus every collision circle.
  - clear(x,z,r) (:29-39) reads ctx.free, anchors.player_car, L.alleys, L.store.door, spawn.player, spawn.robber, getawayCar and robberPath.
    - Brisbane spawn has no `robber`, so clear() would throw (sp.robber.x).
  - sides (:42-59): per street and per sg ±1:
    - kerb = c+sg*half
    - faceRoad = heading facing the road
    - at(t, inset) = point at inset metres from the kerb into the footpath
    - faces = spans between cross streets' building lines, longer than 8 m, filtered by L.propZone
    - toRoad
  - spot(side, face, t, inset, r) (:61-71) tries t, ±1.7, ±3.4 inside face ±1.2 and returns [x,z,t]. add(side, face, t, inset, r, parts, heading, col) (:72-77) places at y = CH and adds the collider.
  - Downtown one-offs keyed on street ids: bus shelter on 'meridian-1' (:89-105), post boxes, store door papers and A-frame (:203-207), works area (:258).
  - level.life carts and sheds (:108-133). Trees on tree pits or along the major street (:141-152). River park (:156-171).
  - Per face (:174-200):
    | Item | Where | Inset |
    |---|---|---|
    | hydrant | every 2nd face, face0+8 | .55 |
    | bin | face0+2.6 (all faces on a major street, 60% otherwise); also face1-2.8 on a major street | .75 |
    | cabinet | face1-5.2 | .9 |
    | paper-box huddle | face0+5 | .8 |
    | meters every 6.6 m (major core) or one pay station | – | .45 / .7 |
    | benches | – | .95 |
    | bike racks with bikes | – | .85 |
    | planters | major street | .85 |
  - Bollards at intersection corners (:210-216), using it.halfX/halfZ offsets [1.15,1.15], [.62,2.75], [2.75,.62].
  - Café barriers and A-frames from L.lots fronts (:219-237).
  - clutterLate (:240). Gutter litter and cones (:243-255; litter on the road at y=0 at inset −.05 to −.45). Alleys (:261-283). Closures at the playable edge (:286-293).
  - clutterEarly (clutter.js:168): shed and cart on the major street.
  - clutterLate (clutter.js:205):
    - Banners and pole signs on G.street.poles. Needs p.street, p.t, p.side from buildLamps (:213-227).
    - Span wires between consecutive poles on a street (:229-236). String lights on 'fourth' (:239-251).
    - Utility poles every 31 m on ring streets with wires between them (:254-271). Bag piles (:274-284). Crates (:287-295).

======================================================================
2. PLACEMENT ROUTINES: WHAT LEVEL DATA THEY READ, AND WHAT AN ADAPTER MUST SUPPLY
======================================================================
2.1 What is assumed, routine by routine
- Most routines (lamps, signs, ironwork, tree pits, markings, wear, and props sides and faces) read:
  - street.axis ('x'|'z'), c, half, sidewalk, from, to
  - lanes[] (lateral offsets), parking[], oneway (±1), major, noParking, runPhase, id, name
  - kerbRuns(level, s), which needs every other street perpendicular
  - alleyMouths (axis 'x' only)
  - positions as onStreet(s,t,o) or the props side.at(t, inset)
  - headings as axis-aligned constants: lamps.js:63 (dx,dz), signs.js:33-34, props faceRoad index.js:46 and toRoad :57
- layout.js derives blocks from intersections by exact coordinate equality (eps .01, :21-24, :69). That is pure grid logic and cannot take polylines.
- signals.js needs L.corners {c, o, d, q, sx, sz, streetA, streetB, inter} and intersections {id, x, z, halfX, halfZ, terminal}. Its two-axis phase model is everywhere: ew = sx*sz > 0, S.ew and S.ns, stateFor('x'|'z').
- Constant y everywhere:
  - H = level.curbH for anything on the sidewalk (lamps.js:65-70, signals.js:104, signs.js:21, props CH)
  - 0 or YR for the road (ironwork, wear, markings, gutter litter at props index.js:247)
- Colliders use y0 0 (see 0.F).
- Clearance data:
  - level.spawn.robberPath (layout.js:132; props index.js:27-36)
  - level.shots (inShotLine, layout.js:145)
  - level.anchors.player_car (lamps.js:116, signs.js:13, props :31)
  - level.store.door (props :33)
  - level.propZone (props :54-55)
  - level.playable (props :45, :289)
  - level.trees === false (ironwork.js:140, props :145)
  - level.plainPoles (clutter.js:209)
  - level.terminalJunction (props :65)
  - level.lots with fronts, groundFloor, district (props :219-237, clutter.js:174, :208, :288)
  - level.river.park (props :156)
  - level.life (props :108)
  - G.surfaceAt (lamps.js:117, clutter.js:259, wear.js:210-214)
  - G.mats.puddleAt (props :252)

2.2 What the adapter must supply for arbitrary polylines on hills
a) Kerb stations on a run: at(s, inset) → {x, z, y, tx, tz, nx, nz, heading}
   - s is arc length along the kerb.
   - n is the unit normal toward the road. For build-map kerb edges n = (dz,-dx)/len (verified; see 0.C).
   - The footpath is at -n. inset > 0 moves into the footpath, which matches props side.at(t, inset).
   - heading = atan2(nx, nz) faces the road, the same as props faceRoad. heading+π faces the buildings. Along-kerb heading = atan2(tx, tz) (the props `along`).
   - y = surfY('walk', x, z), the draped plane (see 0.D). For gutter and road items use y = surfY('road', ...).
   - A per-station heading is required: props uses one faceRoad per side, but Brisbane kerbs curve.
b) Run ends: the s where each corner or junction zone starts and ends, replacing kerbRuns' a0/b0 and the `r.a0 === s.from` tests. Also an "edge of map" flag.
c) Corners: {x, z, y; kerb arc points; bisector (the corner's o+d into the footpath); the two arms with their kerb run ids and s; a junction id}. signals.js:92-93 places the pole at c + (o+d)*(R−.78)/√2, which generalises to corner apex + bisector*~0.8 m. Drains need the s 3.1 m before and after the arc (ironwork.js:50). Ped ramps need the s at each arc end (layout.js:66-67).
d) Junctions: centre (x, z, y), arms with bearings (heading pointing out of the junction), width, lanes, oneway and which lanes are inbound, stop-line position per inbound arm, crosswalk band per arm, control type (signals, give_way, stop, roundabout, none).
e) Lane offsets per road, left of travel positive, from road.width, road.lanes and road.oneway. Mirror travelSign for left-hand traffic (see 4.1).
f) Heights:
   - surfY(kind, x, z), exact.
   - baseY(x, z, r) = min of surfY over the footprint, for plumb items.
   - A ground normal for flat decals (tilt the disc or rect matrix), or a yf(x,z) callback per vertex.
g) Clearance: a Brisbane stand-in for robberPath (empty), shots (data/brisbane/index.js:175), player_car anchor, spawn.player and police. Remove the store door and robber dependencies (index.js:33-34) or give clear() safe defaults.
h) A run classification replacing `major`, `core` and propZone: road.cls (primary, secondary, trunk count as major), districtAt(x,z) (data/brisbane/index.js:107), maxspeed, distance to CBD.

======================================================================
3. LIGHTS AND THE SIGNALS API
======================================================================
3.1 G.render.addLight(o), render/lights.js:188
  - Options: o = {type 'spot'|'point', pos [x,y,z], dir, color, intensity, distance, angle, penumbra, on, halo, haloSize, haloOnly, haloCore, cat}.
  - Returns a handle h with mutable h.pos (Vector3), h.color (Color), h.on, h.intensity, h.set({...}) and h.remove().
  - The pool is fixed: points 24 and spots 8 by default (:159). Lights are re-pointed every frame by score (:220-231). FAR_CUT is 260 (:243-252). Halos are capped at 768, nearest first (:18, :394-404).
  - Category: cat defaults to lightState.cat, which is the module name (main.js:219). The time-of-day gain per category is gains[cat] ?? 1 (lights.js:187), filled from data/tod.js lights {street, buildings, props, vehicle, billboards}.
  - Registrations:
    - Street lamps: luminaire spot (lamps.js:28), alley points (:89), ped points (:126). All go into ctx.lamps → G.street.lamps [{x,y,z,light,kind,pole}], read by fx/weather.js:129 for drizzle.
    - Signals: glows cat 'signal' (signals.js:74) and masts cat 'signal' (:217). 'signal' has no gain, so signals stay on at all times of day. That is correct.
    - Props: ctx.light (context.js:55) for the shelter, cart and shed; beacons (context.js:52, on:false, toggled in update).
  - Brisbane: wrap lamp building in lightState.cat = 'street', props in 'props', and pass cat:'signal' for signal glows. A good Brisbane lamp count is roughly 1 per 30 m of kerb run, about 2-3k. That is fine for scoring but halos sort when there are more than 768. Optionally set h.on = false for lamps in LOD-far cells.
3.2 How signals drive traffic and pedestrians
  - Updater (signals.js:265-277): every frame t = (time + S.offset) % 50, then stateAt(t) sets S.ew and S.ns ('green'|'amber'|'red') and S.walkEW and S.walkNS (0 don't walk, 1 walk, 2 flashing).
    - S.offset = f(x, z) is a rough green wave (:49).
    - A key hash avoids work when nothing changed. apply(S) rewrites the vertex colours of the '@signal_lights' mesh at the lens ranges {start, count}. That is why this mesh is kept whole in LOD (index.js:91), and glow colour and y move between the three lamps (:259-263).
    - index.js:98 runs one update at build.
  - G.street API (index.js:100-116):
    {group, lamps, signals, treePits, tris, layout, poles, stopLines:[{street,t,sign,lanes}], crossings:[{street,t0,t1,end}], manholes:[{x,y:0.01,z}], drains:[{x,y:0,z}], signalAt(x,z,pad) (AABB on halfX/halfZ), update(dt)}
  - Consumers:
    - game/traffic.js:62-65: it.sig = G.street.signals.find(S => S.id === intersection.id), then stateFor(ax) where ax is 'x' or 'z'.
    - game/peds.js:30: signalAt matches S within 1 m of a crossing's x, z. peds.js:259-262 reads walkEW or walkNS depending on the ped line axis.
    - world/landmarks/port_authority.js:383 finds the terminal signal.
    - fx/weather.js:90 (manholes) and :129 (lamps).
  - Brisbane today has traffic count 0 and ped count 0 (data/brisbane/index.js:168-169). Nothing consumes signals yet, so the adapter defines the contract. Suggested shape:
    S = {id, x, z, y, arms:[...], phases:[{arms:[armIdx...]}], state:[...], stateFor(axis) (compat: 'x' = phase 0, 'z' = phase 1), stateForArm(i), stateForHeading(h), walkFor(armIdx), ew/ns/walkEW/walkNS kept as aliases of phases 0 and 1}
  - Phase grouping: arms whose bearings differ by 180°±35° share a phase. A leftover arm gets its own phase (three-phase plan). The walk for a crosswalk across arm i runs with the phase that does not contain arm i (the same as the old rule: walkEW is on while the EW phase is green).

======================================================================
4. NYC-SPECIFIC VS REUSABLE; AUSTRALIAN REPLACEMENTS
======================================================================
4.1 Must change for Brisbane
  - travelSign (markings.js:45) and every "lanes facing this mast" test (signals.js:99), plus lane direction in traffic.js:46 and the head facing: right-hand traffic. Use level.driveSide (unused today) to flip.
  - Double yellow centre line (markings.js:117) → white. Australian practice: broken white centre line, or continuous double white barrier lines. Yellow is for no-stopping edge lines only.
  - Yellow kerb-face paint (markings.js:72) → yellow continuous edge line on the road about 0.3 m from the kerb, using paintStrip. The kerb face stays unpainted.
  - Continental crosswalks (:156-170) → at signals, two parallel white transverse lines about 0.15-0.3 m wide, 2.4-3 m apart. Zebra stripes only at the 8 OSM zebras. Stop lines are white and solid. Give-way lines are dashed white transverse lines. Use paintStrip in dash loops.
  - Signs (street/atlas.js:35-61, :100-120):
    - US parking regs, SPEED LIMIT 25, NO TURN ON RED and PUSH BUTTON TO CROSS → AU speed sign (white, red ring, number from road.maxspeed: 40/50/60), GIVE WAY (inverted red triangle; 204 OSM nodes), STOP octagon (104), AU parking signs (green "P" and time plate, red "no stopping" symbol).
    - Ped push-button plaque → an AU audio-tactile push button: a yellow-housed button with a tactile arrow. Wording must be invented or generic (repo rule, atlas.js:2).
    - Street-name blades: the colour is one fill constant (atlas.js:19). The task suggests green with white text; check BCC blade colour against reference photos before committing.
    - The atlas layout must change: 354 names need a dedicated name atlas (e.g. 4096² at 512×56 per name, or a few pages) keyed by road name, not by street id.
  - Ped heads: 'hand' and 'walk' drawn white and tinted HAND/WALK (signals.js:17, atlas :65-84) → red standing man and green walking man. Recolour HAND to red and WALK to green, and redraw the 'hand' glyph as a standing figure.
  - Signal hardware: the US mast arm with heads over every lane and a yellow-bordered backplate (:54-64, :133-173) → Brisbane joint-use poles.
    - Typical layout: a post-mounted lantern on each corner, mast arms with outreach heads only on multi-lane approaches, and the street light on the same pole.
    - Target boards are black, sometimes with a white or yellow border; check against photos. head() takes any facing and absolute y, so it is reusable once extracted from the closure.
    - Add 3-aspect arrow lanterns for turn phases if wanted (LED lens region).
  - Hydrant (F.hydrant): Brisbane hydrants are underground. Use a small iron lid in the footpath (iron atlas valve or cover_small), a blue raised reflective pavement marker on the road centre line, and a marker plate or post at the kerb. Verify against references.
  - Manhole wording SEWER/WATER (iron_atlas.js:95-96) is fine as generic text. Keep wording invented and avoid utility brand names.
  - NYC Con Ed steam stacks, vent grates and steam manholes: drop them.
  - Remove or retheme:
    - newspaper boxes (paperBox)
    - single parking meters (Brisbane uses pay stations; F.payStation is reusable with retexture)
    - US blue postBox → AU red post box with a white band and invented wording (43 OSM nodes)
    - sidewalk shed and hot-dog cart (NYC)
    - 'MERIDIAN' banners
    - fixed-text atlas regions (props/atlas.js:7-23): cityworks, dumpster 'HARBORLINE', cabinet 'SIGNAL CTRL'
  - Lamps: the cobra head at 2600 K (LAMP_COLOR lamps.js:8, used inside luminaire) → Brisbane LED roadway luminaires, flat heads, about 4000 K. Needs a colour parameter.
  - Bins: F.bin is an NYC wire basket → a council footpath bin, a 240 L wheelie bin in an enclosure, with invented wording. Add residential wheelie bins at the kerb on collection day in Spring Hill and Petrie Terrace: dark green body with lid colour for general waste, recycling (yellow) or green waste (lime). New Parts needed.
  - Bus stops: OSM gives 319 positions with shelter, bench and bin tags. Use F.busShelter (retheme 'busstop' region, props/atlas.js:123) and add a bus-stop flag or J-pole with the stop name and id from OSM name and ref. Platform kerb buildouts are optional.
  - Tactile pads: iron atlas 'tactile' → yellow truncated-dome TGSIs, or stainless studs in the CBD.
  - Power poles and overhead wires (Spring Hill): K.utilityPole (clutter.js:40) is directly reusable. Make it taller (about 11-12 m) and add a street-light bracket: luminaire(ctx, x, z, y0≈8.5, dir to road, reach 2-3).
    - Wire stringing as in clutterLate :264-270: wires between consecutive poles at the same lx and y from P.wires, comms from P.comms.
    - Service drops to houses as in :222-224, using building rings in map.buildings.
    - There are no OSM power lines, so place poles along one side of residential and tertiary runs in Spring Hill and Petrie Terrace districts (districtAt), every 35-45 m.
4.2 Reusable as-is (geometry is generic)
  - Geometry and batching: Buf/Bufs/mat/T/taper/tubeAlong/gridSurface (geom.js), Parts/Batch/xf/tubeGeo/extrudeGeo (kit.js), frame (place.js:8).
  - Street pieces: luminaire, the cobra pole parts (change colour and head), the sign post builder, drain grate plus kerb inlet plus hood (an AU side-entry pit is very similar), the manhole disc and tar ring, tactile pads, leaves, gum, stains, cracks, utility patches (needs yf).
  - Kits:
    - F: bench, bollard, bikeRack and bike, cabinet (signal controller, retexture), planter, aFrame, cone, cafeBarrier, payStation, busShelter (retheme), treePit
    - K: cable, poleSign, utilityPole, bagPile, crateStack
    - all of A and C (jersey, water barriers, barricades, truck, skip, arrow board; change text to AU)
  - Instanced litter, leaves and cans; makeTree and makeFoliage('summer'); scanned models.

======================================================================
5. INSTANCING, BATCHING AND LOD CELLS
======================================================================
- Street: one Buf per material key (geom.js:84-87).
  - Buf.addGeo(geo, matrix, uvr) bakes transformed template geometry (geom.js:54-69).
  - build() makes one indexed BufferGeometry (Uint32 when more than 65535 verts) (:71-80). One mesh per material (index.js:76-86), about 25 draw calls.
  - Then G.lod.splitGroup(group, modeOf, 120): '@signal_lights' is kept whole (null), road, pavements and paint are 'ground', everything else is 'detail' with a 120 m range (index.js:87-91).
- Props: Batch (kit.js:138).
  - place(parts, m) clones every part's geometry and applies the matrix (:146-152). build() runs mergeGeometries per material key into one mesh each (:154-172).
  - Scanned models are InstancedMesh per sub-mesh (models.js:29). Leaves, scraps, cans and beacons are InstancedMesh (context.js:78-126).
  - Then G.lod.splitGroup(ctx.group, m => m === beaconMesh ? null : 'detail', 100) (props index.js:298).
- lod.js:
  - cells = level.cells [{id, minX, maxX, minZ, maxZ, range}] (:13). On only if there are more than 1 (:14).
  - split() puts each triangle into a cell by its centroid (splitGeometry :24-52). splitInstanced goes by instance position (:73-89).
  - Modes: 'detail' is drawn while the camera is within min(range, cell.range) of the cell rectangle, with 24 m hysteresis (:10, :101-108, :124-138). 'ground' is always drawn but split for culling. 'far' is drawn only when far.
  - prewarm renders all detail once to a 1-pixel target (:114-123). Distance is in 2D, so y is ignored (fine on hills).
  - cellAt is a linear scan over cells per triangle (:15-20). Brisbane with about 100 cells and millions of triangles makes the split slow at boot. Either keep about 60-90 cells (300 m squares over the 2076 × 3324 m extent gives about 7×12) or add an O(1) grid lookup in lod.js (small change).
- For Brisbane:
  - Add level.cells to data/brisbane/index.js (e.g. a regular 256-300 m grid, range about 150 for detail). Then G.lod.splitGroup works on any group Brisbane builds. Also split the existing tree InstancedMeshes (world/brisbane/index.js:220-226).
  - Do not bake the whole city through Batch.place: it clones geometry per placement, and the bin alone is hundreds of triangles. At about 157 km of kerb this is tens of millions of triangles. Instead:
    - (a) Turn each Parts type into per-material merged template geometry once, and draw it as an InstancedMesh with one matrix per placement. lod.splitInstanced already splits these by cell. Or
    - (b) build per-cell Batches lazily on first approach, like the terrain hi-res chunks (world/brisbane/index.js:65-79).
    - Approach (a) also makes pitched or tilted matrices free.
  - Keep the signal lens mesh whole: a few hundred junctions is fine. Or move lens state to InstancedMesh instanceColor, as the beacons do.

======================================================================
6. CONCRETE ADAPTER DESIGN
======================================================================
6.1 Pipeline extension (tools/brisbane/build-map.mjs, next to the trees at :321; output into map.json)
  - map.furniture = [{k, x, z, node, ...}] where k is one of signal, ped_signal, crossing, give_way, stop, lamp, bus_stop, bench, bin, bike_parking, post_box, phone, tap, bollard, kerb_ramp.
    - Keep only the tags needed: traffic_signals:direction, crossing kind, bus_stop shelter/bench/bin/name/ref, kerb type.
    - Project with the same P() used for trees. Keep the node id so features can be matched to road.nodes.
  - Optionally precompute kerb runs and junctions in the tool, so the game does not do it at boot.
6.2 Data structures (built once by a new src/world/brisbane/streetdata.js; pure data, no THREE)
  KerbRun {
    id, road (map road ref), roadName, cls, major, maxspeed, district, side: 'L'|'R' of road pts direction,
    pts: Float32Array [x,z]* (the chained road|walk kerb edges, resampled to 1 m), s: Float32Array cumulative,
    len, walk (footpath width: road.walk, or measured as the distance to the walk|none edge behind),
    startJ, endJ (junction id or null), startCorner, endCorner (corner id or null),
    zones: [{s0, s1, kind: 'corner'|'crossing'|'stop'|'bus_stop'|'driveway'|'ramp'}],
    at(s, inset=0) → {x, z, y, tx, tz, nx, nz, heading}
  }
  Corner { id, junction, x, z, y, apex [x,z], bisector [bx,bz] (into the footpath), runA, sA, runB, sB, armA, armB, arc: [[x,z]...] }
  Junction { id, nodes[], x, z, y, radius,
    arms: [{ road, bearing, width, lanes, oneway, inbound (bool per lane), stop: {x,z,heading} | null, crossing: {ax,az,bx,bz,width} | null, kerbL, kerbR }],
    corners[], control: 'signals'|'give_way'|'stop'|'roundabout'|'none', phases: [[armIdx...]] }
6.3 Derivation steps
  1. Kerb chains: read L.surfaces.kerb 4 floats at a time. Keep an edge if maskAt(mid + 0.7n) is road (1) and maskAt(mid − 0.7n) is walk (2), with n = (dz,-dx)/len. Chain while endpoints coincide (to 1e-3). Break the chain on a class change.
  2. Road association: for each 1 m station call L.nearestRoad(x, z, road.width/2 + 2) (data/brisbane/index.js:66). Side = sign of cross(roadTangent, p − foot). Split the chain where the road id changes or a corner is detected.
  3. Junction clusters: node degree of 3 or more from road.nodes over at-grade roads, plus ends shared by 2 or more roads at a bend. Union-find nodes closer than max(arm widths)/2 + 8 m, to merge dual carriageways and slip lanes. Centre = mean. Arms = road polylines leaving the cluster; bearing from the centre to the point 15 m along.
  4. Corners: for each pair of angularly adjacent arms, take the kerb station nearest the junction centre inside the angular wedge. The corner zone runs from there to where the run's heading stops turning (more than 2° per m) or to the edge of the crosswalk band. That gives sA and sB, the run ends that replace kerbRuns' a0 and b0.
  5. Control:
     - Signal nodes go to the junction cluster within 40 m along the same road. Their direction tag plus road direction marks the approach arm and the stop-line position (the node itself).
     - give_way and stop nodes are handled the same way per arm.
     - Crossing nodes give crosswalk positions on arms and mid-block: ped_signal or crossing=traffic_signals away from junctions are mid-block signalised crossings, which get ped heads on both kerbs.
     - Roundabouts: OSM junction=roundabout on ways, if the pipeline keeps that tag.
  6. Heights:
     - surfY(kind, x, z): bucket L.surfaces[kind] triangles into an 8 m grid at load. Find the containing triangle with barycentrics and interpolate Ty at its 3 vertices, plus lift (matching world/brisbane/index.js:99).
     - baseY(x, z, r) = min over centre and 4 rim samples.
     - normalAt from the triangle plane.
6.4 Functions to reuse and the minimal refactors
  - Reuse directly:
    - luminaire(ctx, px, pz, y0, dx, dz, reach) with y0 = baseY + 7.95 and (dx, dz) = n. ctx needs {G, B: Bufs, lamps: []}. Add a colour and cat argument.
    - Buf, Bufs, mat, T, taper, tubeAlong; paintStrip (pass y, or add a yf variant: it is one line, :35); Buf.flat with per-vertex y.
    - makeAtlas and makeIronAtlas (street); makeFurniture, makeClutterKit, makeAlleyKit, makeClosureKit, makeTree (props); context.js makeContext (needs only G); lod.splitGroup.
  - Extract into exported functions (small edits, no behaviour change for Times Square):
    - signals.js head, pedHead, visorGeo and the pole body (:20-88, :108-112) → signalKit(ctx). The timing (:235-277) → makeSignalPlan(ctx, signals, phaseFn).
    - signs.js post (:12-27) with a base-y argument.
    - ironwork.js manhole and ring (:14-27), the drain builder (:46-59) with p = station and a y function, and pit (:115-138) with a rotation and a y function.
    - wear.js ribbon and blob (:39-65).
    - lamps.js pole body (:65-69) → lampPole(ctx, x, y, z, dx, dz).
    - props add() and spot() generalised to take a KerbRun: at(s, inset), heading = station.heading, y = baseY.
  - Placement on a KerbRun r (TSQ spacings kept; change at the tuning step):
    - lamps: every 27 m, alternating the side per road (lamps.js:45-49), at inset −0.62 relative to the kerb line toward the footpath.
      - In residential Spring Hill, put the lamp on the power pole with a bracket instead.
    - signal poles: at each signalled corner, apex + bisector*0.8.
      - Arm toward the inbound lanes of the arm whose traffic faces it, with left-hand traffic.
      - Ped heads face the two crosswalks landing on the corner. Head heights are relative to baseY.
      - Plus a post-mounted lantern on the far-side median if one exists.
    - give way and stop signs: on the inbound kerb at the stop-node station, about 1 m before the line, facing approaching traffic (heading = atan2(−tx, −tz) for traffic moving +t).
    - Street-name blades: one pair per junction corner, at the signal pole or a dedicated post.
    - Speed signs: after each junction, per road.maxspeed.
    - Parking and no-stopping signs: every ~23 m on runs where parking is inferred (not on major roads).
    - Bus stops: from map.furniture bus_stop. Project to the nearest KerbRun station; place shelter, bench and bin per tags, with the shelter set back 1.35 m (props index.js:98). Add the flag pole.
    - Drains: 3.1 m before and after every corner zone, plus every ~40 m on long runs downhill of high points (use Ty along s).
    - Manholes: on lanes from lane offsets, at surfY('road') with a tilted disc.
    - Tree pits only where OSM trees fall within 1.5 m of a footpath station. Brisbane trees come from data, so build grates under those trees rather than new trees. Rotate the grate to the kerb tangent.
    - Bins, benches and bike parking: from OSM amenity nodes when present (649 benches, 267 bins, 157 bike parking). Otherwise the props per-face rules (index.js:174-200) on runs within a propZone made of the CBD, Spring Hill and the river districts.
    - Bollards from barrier=bollard (102). Corner bollards along the bisector.
    - Utility poles and wires: as in 4.1.
    - Litter, leaves and gum: the same rates, with y from surfY.
  - Slope handling:
    - Keep posts and poles plumb with base at baseY − 0.03.
    - Flat decals take the ground normal, by tilting the mat() or xf() rx/rz, or by per-vertex y via yf.
    - Long items (bench 1.8 m, shelter 4.4 m, planter, café barrier, paper-box huddle) go at the footprint's min y with a concrete plinth or leg extension down to the ground. Skip them where the footprint spans more than 0.25 m of rise. Never pitch them.
  - Colliders: G.collision.addCircle({x, z, r, y0: base − 0.3, y1: base + h}), and the same for ctx.box. ctx.circle and ctx.box already take y0 and y1 (context.js:39-44); pass base-relative values.
  - Lights: G.render.lightState.cat = 'street' while building lamps and signals, then 'props', then restore 'brisbane'. Signal glows pass cat:'signal' explicitly (as now).
  - Publishing: set G.street = {group, lamps, signals, treePits, poles:[{x, z, r, street: run, t: s, side}], manholes:[{x, y, z}], drains:[{x, y, z}], stopLines, crossings, signalAt(x, z, pad), update}. main.js:220 assigns G[name] only for the module's own name, so either:
    - add a 'street' entry that resolves to a Brisbane street module (MODULE_PATHS main.js:40-45, plus level.modules order ['brisbane', 'street', ...]), or
    - assign G.street inside the brisbane module.
    clutterLate needs poles[].street, .t and .side; fx/weather needs manholes with a real y (and its y 0.01 and floorY 0 must use h.y).
  - LOD: give level.cells a grid. After building, call G.lod.splitGroup(group, m => m.name === signal lens mesh ? null : 'detail', 120) for furniture, and 'ground' for paint and decals.

Files read (absolute): /home/user/gta-grammar-streets/src/world/street/{index,layout,geom,ground,markings,lamps,signals,signs,ironwork,iron_atlas,wear,atlas,selfcheck,showcase}.js, /home/user/gta-grammar-streets/src/world/props/{index,context,place,kit,furniture,clutter,models,tree,atlas,steamstacks}.js (alley.js and closure.js: kit signatures and comments only), /home/user/gta-grammar-streets/src/world/lod.js, /home/user/gta-grammar-streets/src/render/lights.js, /home/user/gta-grammar-streets/src/main.js, /home/user/gta-grammar-streets/src/core/collision.js, /home/user/gta-grammar-streets/src/game/{traffic,peds}.js, /home/user/gta-grammar-streets/src/fx/weather.js, /home/user/gta-grammar-streets/src/data/{tod,city}.js, /home/user/gta-grammar-streets/src/data/brisbane/index.js, /home/user/gta-grammar-streets/src/world/brisbane/index.js, /home/user/gta-grammar-streets/tools/brisbane/{build-map.mjs,extract_osm.py}, /home/user/gta-grammar-streets/tools/brisbane/cache/osm.json, /home/user/gta-grammar-streets/public/data/brisbane/{map.json,ground.json,ground.bin,surfaces.bin}. docs/CONTRACT.md does not exist; the G.street contract above is taken from street/index.js:100-116 and its consumers.