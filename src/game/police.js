// Police: cruisers that respond, pursue and search, and officers who get out to arrest or shoot.
import * as THREE from 'three';
import { clamp, angleDelta } from '../core/util.js';

export function makePolice(G, world) {
  const units = [];     // { v, state, node, officers: [], stuck, reverse, searchNode, sirenLoop, age }
  const officers = [];  // actor-like { char, unit, alive, health, state, fireAt, arrestT }
  const rng = world.rng.fork('police');
  const o3 = new THREE.Vector3(), d3 = new THREE.Vector3(), tmp = new THREE.Vector3();
  let spawnCooldown = 0, arrestCar = 0, pinned = 0;
  const circ = { x: 0, z: 0 };
  // sight lines and feelers stand this high above the ground: on a level on hills (level.aiGroundY) above the ground
  // there, on the flat levels above y = 0 as always
  const aiY = G.level.aiGroundY || null, up = (x, z, h) => (aiY ? aiY(x, z) + h : h), reach = G.level.policeSpawnReach || Infinity;
  // a level's own lane graph (Brisbane: world/brisbane/gamefix.js) may bring more: compOf (the graph is in parts with no
  // route between them: spawn in the player's), clearLine (drive straight at a goal only along the road), searchNode
  // (where a searching unit prowls next); and then the units also back out when they make no headway (nose to nose)
  const lanesNav = !!world.nav.searchNode;

  function pickSpawn(maxD = reach, anyPart = false) {
    const p = world.player.pos; let best = null, bs = -Infinity; const ranked = world.nav.routeLen ? [] : null;
    const pc = world.nav.compOf && !anyPart ? world.nav.compOf(p.x, p.z) : null;
    for (const s of G.level.spawn.police) {
      if (pc !== null && s.comp !== undefined && s.comp !== pc) continue;
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      if (d < 70 || d > maxD) continue;
      const taken = units.some((u) => Math.hypot(u.v.pos.x - s.x, u.v.pos.z - s.z) < 14);
      if (taken) continue;
      const hidden = !G.collision.lineOfSight({ x: s.x, y: up(s.x, s.z, 1.4), z: s.z }, { x: p.x, y: up(p.x, p.z, 1.4), z: p.z });
      const score = (hidden ? 60 : 0) - Math.abs(d - 130) + rng() * 20;
      if (ranked) ranked.push([score, s, d]);
      if (score > bs) { bs = score; best = s; }
    }
    // (a lane graph with one-way streets and a rail corridor: a point 130 m away can be a kilometre round by road.
    // The best 40 by the score above are marked down by how much further they are by road than the crow flies)
    if (ranked && ranked.length) {
      ranked.sort((a, b) => b[0] - a[0]); bs = -Infinity;
      for (const [score, s, d] of ranked.slice(0, 40)) { const l = world.nav.routeLen(s.x, s.z, s.heading, p.x, p.z), adj = score - Math.min(400, Math.max(0, l - d * 1.6) * 0.25); if (adj > bs) { bs = adj; best = s; } }
    }
    // (nothing within the level's spawn reach: any point at all; on a lane graph in parts, in the player's part first)
    return best || (maxD < Infinity ? pickSpawn(Infinity, anyPart) : pc !== null ? pickSpawn(reach, true) : null);
  }
  function spawnUnit() {
    const s = pickSpawn(); if (!s) return null;
    const v = G.vehicles.spawn('cruiser', { x: s.x, z: s.z, heading: s.heading });
    v.lights({ head: true, siren: true }); v.parked = false;
    const u = { v, state: 'respond', officers: [], stuck: 0, reverse: 0, searchNode: null, age: 0, avoid: 0, sirenLoop: null, dismounted: false };
    units.push(u);
    return u;
  }
  function removeUnit(u) {
    u.sirenLoop?.stop(); for (const o of [...u.officers]) removeOfficer(o);
    G.vehicles.remove(u.v); units.splice(units.indexOf(u), 1);
  }
  function removeOfficer(o) {
    world.unregister(o); G.characters.remove(o.char);
    officers.splice(officers.indexOf(o), 1); const i = o.unit.officers.indexOf(o); if (i >= 0) o.unit.officers.splice(i, 1);
  }
  // Officers getting out: both front doors swing open on their hinges (the same doors the player uses), and the two
  // officers are on their feet in the gap behind each door a moment later. The doors stay open while they are out.
  // (They do not play the climbing-out motion the player has: they appear standing behind the opened door.)
  function dismount(u) {
    u.dismounted = true; u.outT = 0; u.out = false;
    for (const side of ['L', 'R']) world.doors?.swing(u.v, side, 1.12, 3.6);
    G.audio?.play('car_door_open', { pos: u.v.pos });
  }
  function shutDoors(u) { for (const side of ['L', 'R']) if (u.v.doorAngle?.(side) > 0) world.doors?.swing(u.v, side, 0, 3.6); }
  function officersOut(u) {
    u.out = true;
    for (const side of ['L', 'R']) {
      const P = world.doors && u.v.doorInfo ? world.doors.points(u.v, side === 'L' ? 1 : -1).B : null;
      const d = P ? u.v.toWorld(P[0], 0, P[1]) : u.v.doorPos(side); circ.x = d.x; circ.z = d.z; G.collision.resolveCircle(circ, 0.35);
      const char = G.characters.spawn('cop', { x: circ.x, z: circ.z, heading: u.v.heading, variant: officers.length });
      const o = { kind: 'cop', char, unit: u, alive: true, health: 100, fireAt: G.time.t + 1.2 + rng(), arrestT: 0, speed: 0,
        damage(a) { if (!o.alive) return; o.health -= a; if (o.health <= 0) { o.alive = false; char.play('die'); char.setState('dead'); world.wanted.atLeast(4, 'officer down'); } else { char.play('hit'); world.wanted.atLeast(3, 'shot at police'); } } };
      officers.push(o); u.officers.push(o); world.register(o);
    }
    G.audio?.play('police_shout', { pos: u.v.pos });
  }

  // Aim point for driving from node a to node b: on the right-hand lane, `ahead` metres past
  // the car's own projection onto that segment.
  function segmentAim(a, b, pos, ahead) {
    const sx = b.x - a.x, sz = b.z - a.z, len = Math.hypot(sx, sz) || 1, ux = sx / len, uz = sz / len;
    let t = ((pos.x - a.x) * ux + (pos.z - a.z) * uz + ahead) / len; t = clamp(t, 0, 1);
    return world.nav.lanePoint(a, b, t);
  }


  // ---- turning round (lane graph levels) -------------------------------------------------------------------------------
  // A unit facing away from where it must go, on a road with room, turns round at once (a 3-point turn: lock over and
  // forward, lock the other way and back, again) rather than carry on the way it faces round a long loop of streets or
  // swing a wide slow circle at the goal's bearing. `u.uturn` is the manoeuvre in progress.
  const UT_WIDTH = 6.5, UT_SAVE = 90;
  const isRoad = (x, z) => G.level.surfaceAt(x, z) === 'road';
  function roadRoom(v, sx, sz) {   // metres of road from the car along (sx, sz), to 8 m
    let n = 0; for (; n < 8; n++) if (!isRoad(v.pos.x + sx * (n + 1), v.pos.z + sz * (n + 1))) break; return n;
  }
  function pathCost(path) { let c = 0; for (let i = 0; i + 1 < path.length; i++) { const e = path[i].edges.find((q) => q.to === path[i + 1]); c += e ? e.cost : 60; } return c; }
  function startUTurn(u, hd, direct) {
    const v = u.v, lx = Math.cos(v.heading), lz = -Math.sin(v.heading);
    const rp = roadRoom(v, lx, lz), rn = roadRoom(v, -lx, -lz);
    if (rp + rn + 1 < UT_WIDTH) return false;
    u.uturn = { hd, direct, side: rp >= rn ? 1 : -1, ph: 'stop', pt: 0, t: 0, n: 0 };
    return true;
  }
  // a live pedestrian in the box 4.7 m ahead (dir 1) or behind (dir -1) the car, 1.6 m either side of its axis
  function pedInBox(v, dir) {
    const pl = world.peds?.peds; if (!pl) return false;
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    for (let i = 0; i < pl.length; i++) { const p = pl[i]; if (!p.alive) continue; const q = p.char.pos, dx = q.x - v.pos.x, dz = q.z - v.pos.z, f = (dx * fx + dz * fz) * dir; if (f > 0 && f < 4.7 && Math.abs(dx * fz - dz * fx) < 1.6) return true; }
    return false;
  }
  // steers the unit through the manoeuvre; false once it is round (or has given up), then the unit drives on as usual
  function runUTurn(u, dt, goal) {
    const v = u.v, c = v.controls, m = u.uturn, fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    m.t += dt; m.pt += dt;
    if (m.direct) m.hd = Math.atan2(goal.x - v.pos.x, goal.z - v.pos.z);
    const diff = angleDelta(v.heading, m.hd);
    if (Math.abs(diff) < (m.direct ? 0.7 : 0.8) || m.t > 14 || m.n > 9) { u.uturn = null; u.utCool = Math.abs(diff) < 0.9 ? 4 : 18; u.stuck = 0; u.prog = null; return false; }
    const blocked = (dir) => {   // something solid, a car or the verge, 3.5 m on the way the car is going (dir 1 ahead, -1 behind)
      const sx = fx * dir, sz = fz * dir, ox = v.pos.x + sx * (dir > 0 ? 1.8 : 2.2), oz = v.pos.z + sz * (dir > 0 ? 1.8 : 2.2);
      o3.set(ox, up(ox, oz, 0.7), oz); d3.set(sx, 0, sz);
      const h = G.collision.raycast(o3, d3, 2.6, { staticOnly: true, noGround: true }); if (h) return true;
      for (const k of [3.4]) { const ang = v.heading + (dir > 0 ? 1 : -1) * 0.5 * m.side * dir, tx = v.pos.x + Math.sin(ang) * k * dir, tz = v.pos.z + Math.cos(ang) * k * dir; if (!isRoad(tx, tz)) return true; }
      for (const o of G.vehicles.list) { if (o === v) continue; const dx = o.pos.x - v.pos.x, dz = o.pos.z - v.pos.z, f = (dx * fx + dz * fz) * dir; if (f > 0.5 && f < 5.5 && Math.abs(dx * fz - dz * fx) < 2.3) return true; }
      return false;
    };
    c.handbrake = false;
    const sp = v.speed;
    if (m.ph !== 'stop') {   // a pedestrian in the way (behind when reversing, ahead when creeping forward): wait, then give the manoeuvre up
      const near = pedInBox(v, m.ph === 'rev' ? -1 : 1);
      if (near) {
        m.pw = (m.pw || 0) + dt; c.throttle = 0; c.brake = 1;
        if (m.pw > 2.5) { u.uturn = null; u.utCool = 6; u.stuck = 0; u.prog = null; return false; }
        return true;
      }
      m.pw = 0;
    }
    if (m.ph === 'stop') {   // brake to walking pace first
      c.steer = m.side; c.throttle = 0; c.brake = 1; if (Math.abs(sp) < 5.5 || m.pt > 2.5) { m.ph = 'fwd'; m.pt = 0; } return true;
    }
    if (m.ph === 'fwd') {
      c.steer = m.side; if (sp < -0.8) { c.throttle = 0; c.brake = 1; return true; }
      c.brake = 0; c.throttle = sp < 6 ? 1 : 0;
      if (m.pt > 0.35 && (blocked(1) || (m.pt > 0.8 && Math.abs(sp) < 0.4) || m.pt > 3.5)) { m.ph = 'rev'; m.pt = 0; m.n++; }
    } else {
      c.steer = -m.side; if (sp > 0.8) { c.throttle = 0; c.brake = 1; return true; }
      c.brake = 0; c.throttle = sp > -4.5 ? -1 : 0;
      if (m.pt > 0.35 && (blocked(-1) || (m.pt > 0.8 && Math.abs(sp) < 0.4) || m.pt > 3)) { m.ph = 'fwd'; m.pt = 0; m.n++; }
    }
    return true;
  }

  function driveToward(u, goal, dt, vmax, stopDist) {
    const v = u.v, c = v.controls, nav = world.nav;
    let aim = goal, hold = false, slowTo = Infinity;
    const distGoal = Math.hypot(goal.x - v.pos.x, goal.z - v.pos.z);
    u.utCool = Math.max(0, (u.utCool || 0) - dt);
    if (u.uturn && runUTurn(u, dt, goal)) return distGoal;
    const direct = distGoal < 55 && (!nav.clearLine || nav.clearLine(v.pos, goal)) && G.collision.lineOfSight({ x: v.pos.x, y: up(v.pos.x, v.pos.z, 0.7), z: v.pos.z }, { x: goal.x, y: up(goal.x, goal.z, 0.7), z: goal.z });
    if (lanesNav && !u.uturn && !u.utCool && !u.reverse && !hold && distGoal > 14 && Math.abs(v.speed) < 16 && (u.utT = (u.utT || 0) - dt) < 0) {
      // (twice a second, for a unit that points well away from the goal)
      u.utT = 0.4;
      const bearing = Math.atan2(goal.x - v.pos.x, goal.z - v.pos.z), away = Math.abs(angleDelta(v.heading, bearing));
      if (away > 2.0 && direct) startUTurn(u, bearing, true);
      else if (away > 1.7 && !direct && nav.startNode) {
        const to = nav.nearestNode(goal.x, goal.z), fwd = nav.startNode(v.pos.x, v.pos.z, v.heading, to), back = nav.startNode(v.pos.x, v.pos.z, v.heading + Math.PI, to);
        if (fwd && back && to && back !== fwd) {
          const pf = nav.route(fwd, to), pb = nav.route(back, to);
          if (!pb.partial && pb.length > 1 && pb[0].edges.some((e) => e.to === pb[1] && !e.contra) && (pf.partial || pf.length < 2 || pathCost(pf) - pathCost(pb) > UT_SAVE && pathCost(pf) > pathCost(pb) * 1.6)) {
            // (round, to the way the lane of the shorter route runs)
            const e = pb[0].edges.find((q) => q.to === pb[1]), p0 = nav.lanePoint(pb[0], pb[1], 0), p1 = nav.lanePoint(pb[0], pb[1], 1);
            if (e) startUTurn(u, Math.atan2(p1.x - p0.x, p1.z - p0.z), false);
          }
        }
      }
      if (u.uturn && runUTurn(u, 0, goal)) return distGoal;
    }
    if (!direct) {
      const to = nav.nearestNode(goal.x, goal.z), from = nav.startNode ? nav.startNode(v.pos.x, v.pos.z, v.heading, to) : nav.nearestNode(v.pos.x, v.pos.z);
      const path = from && to ? nav.route(from, to) : [];
      if (!path.length) aim = goal;
      else if (path.length > 1 && nav.turnAhead) {
        // (a lane graph of short edges: aim nearer at low speed, and slow for the turns ahead rather than cut the corner)
        const sp = Math.abs(v.speed); aim = nav.aimAlong(path, v.pos, clamp(6 + sp * 0.45, 8, 16));
        const turn = nav.turnAhead(path, v.pos, 12 + sp * 1.6); if (turn > 0.35) slowTo = Math.max(6, 22 - turn * 12);
      } else if (path.length > 1 && nav.aimAlong) aim = nav.aimAlong(path, v.pos, 16);   // (a lane graph of short edges)
      else if (path.length > 1) {
        // Already past `from` along the first leg? Then skip it.
        const a = path[0], b = path[1];
        const along = (v.pos.x - a.x) * Math.sign(b.x - a.x) + (v.pos.z - a.z) * Math.sign(b.z - a.z);
        const lateral = Math.abs((v.pos.x - a.x) * Math.sign(b.z - a.z)) + Math.abs((v.pos.z - a.z) * Math.sign(b.x - a.x));
        if (along > -8 && lateral < 12) aim = segmentAim(a, b, v.pos, 16);
        else aim = { x: a.x, z: a.z };
      } else {
        // Same nearest node as the goal but no line of sight: go to the node, then on.
        const n = path[0]; aim = Math.hypot(n.x - v.pos.x, n.z - v.pos.z) > 12 ? { x: n.x, z: n.z } : goal;
        // (the goal is in a part of the lane graph this car cannot reach: wait at the nearest point of its own)
        if (path.partial && Math.hypot(n.x - v.pos.x, n.z - v.pos.z) <= 12) { aim = { x: n.x, z: n.z }; hold = true; }
      }
    }
    const want = Math.atan2(aim.x - v.pos.x, aim.z - v.pos.z);
    let err = angleDelta(v.heading, want);
    let steer = clamp(err * 2.2, -1, 1);
    let target = vmax * (1 - 0.72 * clamp(Math.abs(err) / 0.9, 0, 1));
    if (stopDist && distGoal < stopDist + 14) target = Math.min(target, Math.max(0, (distGoal - stopDist) * 1.2));
    if (hold) target = 0;
    target = Math.min(target, slowTo);
    // Feelers: brake and steer around solid things ahead.
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    o3.set(v.pos.x + fx * 1.8, up(v.pos.x + fx * 1.8, v.pos.z + fz * 1.8, 0.7), v.pos.z + fz * 1.8);
    const ray = (ang, len) => { d3.set(Math.sin(v.heading + ang), 0, Math.cos(v.heading + ang)); const h = G.collision.raycast(o3, d3, len, { staticOnly: true, noGround: true }); return h ? h.dist : len; };
    const reach = 5 + Math.abs(v.speed) * 0.6;
    const ahead = ray(0, reach), left = ray(0.45, reach), rightD = ray(-0.45, reach);
    if (ahead < reach * 0.9 || left < reach * 0.6 || rightD < reach * 0.6) {
      steer = clamp(steer + (left > rightD ? 0.9 : -0.9), -1, 1);
      target = Math.min(target, 4 + ahead * 1.2);
    }
    // Other cars in the way (parked, other units, and the player unless we mean to ram).
    const ram = world.wanted.level >= 3;
    // (lane graph levels) a rammed car that has stopped is boxed in, not shoved along the street: hold against it
    if (lanesNav && ram && world.player.vehicle && Math.abs(world.player.vehicle.speed) < 2 && distGoal < 7) target = Math.min(target, 1.5);
    for (const o of G.vehicles.list) {
      if (o === v || (ram && o === world.player.vehicle)) continue;
      const dx = o.pos.x - v.pos.x, dz = o.pos.z - v.pos.z;
      const fwd = dx * fx + dz * fz; if (fwd < 0.5 || fwd > reach + 6) continue;
      const side = dx * fz - dz * fx; // + = to our left
      if (Math.abs(side) > 2.3) continue;
      steer = clamp(steer + (side > 0 ? -1 : 1) * (1.2 - Math.abs(side) / 2.3), -1, 1);
      target = Math.min(target, Math.max(2, (fwd - 4) * 1.5 + Math.max(0, (o.speed || 0) * (o.parked ? 0 : Math.cos(angleDelta(o.heading, v.heading))))));
    }
    // Stuck: back out.
    if (u.revCool > 0) u.revCool -= dt;
    if (u.reverse > 0) {
      // a pedestrian behind: hold with the brake, and give the reverse up after 1.5 s (no new one for 4 s)
      if (pedInBox(v, -1)) { u.revPw = (u.revPw || 0) + dt; c.throttle = 0; c.brake = 1; c.handbrake = false; if (u.revPw > 1.5) { u.reverse = 0; u.revPw = 0; u.revCool = 4; u.stuck = 0; u.prog = null; } return distGoal; }
      u.revPw = 0; u.reverse -= dt; c.throttle = -1; c.brake = 0; c.steer = u.revSteer ?? -steer; c.handbrake = false; return distGoal; }
    if (Math.abs(v.speed) < 0.8 && target > 3) { u.stuck += dt; if (u.stuck > 1.4 && !(u.revCool > 0)) { u.stuck = 0; u.reverse = 1.3; u.revSteer = null; } } else u.stuck = 0;
    // No headway (lane graph levels): less than 4 m made good in 3.5 s while meaning to move, e.g. two units nose to nose,
    // each braking for the other (target 2: the speed check above never fires). Back out for a random time, wheel to a
    // random side, so that two units do not mirror each other.
    if (lanesNav) {
      if (!u.prog || Math.hypot(v.pos.x - u.prog.x, v.pos.z - u.prog.z) > 4 || target < 1 || distGoal < (stopDist || 0) + 8) u.prog = { x: v.pos.x, z: v.pos.z, t: 0 };
      else if ((u.prog.t += dt) > 3.5 && !(u.revCool > 0)) { u.prog = null; u.stuck = 0; u.reverse = 0.9 + rng() * 1.4; u.revSteer = rng() < 0.5 ? 1 : -1; }
    }
    c.steer = steer; c.handbrake = false;
    if (v.speed < target) { c.throttle = clamp((target - v.speed) * 0.5, 0.25, 1); c.brake = 0; }
    else { c.throttle = 0; c.brake = v.speed > target + 2.5 ? clamp((v.speed - target) * 0.25, 0.2, 1) : 0; }
    return distGoal;
  }

  function updateUnit(u, dt) {
    const v = u.v, w = world.wanted, pl = world.player; u.age += dt;
    // (lane graph levels) a unit that has made under 5 m in 8 s, far from the player and not in sight of them, is pinned
    // (against a prop off the road, or two in a narrow street): it is taken away, and the spawner sends another
    if (lanesNav && u.state !== 'leave' && !u.dismounted) {
      if (!u.bs || Math.hypot(v.pos.x - u.bs.x, v.pos.z - u.bs.z) > 5) u.bs = { x: v.pos.x, z: v.pos.z, t: 0 };
      else if ((u.bs.t += dt) > 8 && Math.hypot(v.pos.x - pl.pos.x, v.pos.z - pl.pos.z) > 60 && !G.collision.lineOfSight({ x: v.pos.x, y: up(v.pos.x, v.pos.z, 1.3), z: v.pos.z }, { x: pl.pos.x, y: up(pl.pos.x, pl.pos.z, 1.3), z: pl.pos.z })) { removeUnit(u); pinned++; return; }
    }
    if (u.uturn && (u.dismounted || w.level === 0 || u.state === 'leave')) u.uturn = null;   // (a manoeuvre never outlives driving)
    u.sirenLoop?.setPos(v.pos);
    if (w.level === 0) {
      // Stand down: lights off, drift away, disappear once out of the way.
      if (u.state !== 'leave') { u.state = 'leave'; shutDoors(u); v.lights({ siren: false }); u.sirenLoop?.stop(); u.sirenLoop = null; u.leaveT = 0; for (const o of [...u.officers]) removeOfficer(o); }
      u.leaveT += dt; v.controls.throttle = 0; v.controls.brake = 0.5; v.controls.steer = 0;
      const d = Math.hypot(v.pos.x - pl.pos.x, v.pos.z - pl.pos.z);
      if (u.leaveT > 25 || (d > 70 && !G.collision.lineOfSight({ x: v.pos.x, y: up(v.pos.x, v.pos.z, 1.3), z: v.pos.z }, { x: pl.pos.x, y: up(pl.pos.x, pl.pos.z, 1.3), z: pl.pos.z }))) removeUnit(u);
      return;
    }
    const onFoot = pl.mode === 'foot';
    const goal = w.seen ? { x: pl.pos.x + (pl.vehicle ? pl.vehicle.vel.x * 0.5 : 0), z: pl.pos.z + (pl.vehicle ? pl.vehicle.vel.z * 0.5 : 0) } : w.lastKnown;
    const dPlayer = Math.hypot(v.pos.x - pl.pos.x, v.pos.z - pl.pos.z);
    if (u.dismounted) {
      // Officers are out. If the player drives away, mount up again.
      v.controls.throttle = 0; v.controls.brake = 1; v.controls.handbrake = true; v.controls.steer = 0;
      if (!u.out) { u.outT += dt; if (u.outT > 0.32) officersOut(u); return; }
      if (dPlayer > 45 || (!onFoot && dPlayer > 22)) { for (const o of [...u.officers]) if (o.alive) removeOfficer(o); u.dismounted = false; u.state = 'pursue'; shutDoors(u); }
      return;
    }
    if (w.seen) {
      u.state = 'pursue';
      let tail = goal;
      if (!onFoot && pl.vehicle && w.level <= 2) {
        // At low heat police shadow the car rather than ram it: fall in behind; if they meet it
        // head-on they pass alongside and come around.
        const ph = pl.vehicle.heading, pfx = Math.sin(ph), pfz = Math.cos(ph);
        const rel = (v.pos.x - pl.pos.x) * pfx + (v.pos.z - pl.pos.z) * pfz;
        if (rel > 4 && Math.abs(pl.vehicle.speed) > 3) tail = { x: pl.pos.x - Math.cos(v.heading) * 3.8, z: pl.pos.z + Math.sin(v.heading) * 3.8 };
        else tail = { x: goal.x - pfx * 7, z: goal.z - pfz * 7 };
      }
      const d = driveToward(u, tail, dt, onFoot ? 20 : 24 + w.level * 2.5, onFoot ? 9 : 0);
      if (onFoot && d < 13 && Math.abs(v.speed) < 5) dismount(u);
    } else {
      // Search: go to the last known position, then prowl nearby intersections.
      const dl = Math.hypot(v.pos.x - w.lastKnown.x, v.pos.z - w.lastKnown.z);
      if (u.state !== 'search' && dl < 22) { u.state = 'search'; u.searchNode = null; }
      if (u.state === 'search') {
        if (!u.searchNode || Math.hypot(v.pos.x - u.searchNode.x, v.pos.z - u.searchNode.z) < 12) {
          if (world.nav.searchNode) u.searchNode = world.nav.searchNode(v.pos, rng);
          else { const here = world.nav.nearestNode(v.pos.x, v.pos.z); u.searchNode = rng.pick(here.edges).to; }
        }
        driveToward(u, u.searchNode, dt, 13, 0);
      } else driveToward(u, w.lastKnown, dt, 24, 0);
    }
  }

  function updateOfficer(o, dt) {
    if (!o.alive) return;
    const pl = world.player, c = o.char, w = world.wanted;
    const dx = pl.pos.x - c.pos.x, dz = pl.pos.z - c.pos.z, d = Math.hypot(dx, dz);
    const face = Math.atan2(dx, dz);
    c.heading += angleDelta(c.heading, face) * Math.min(1, dt * 8);
    const los = d < 60 && G.collision.lineOfSight({ x: c.pos.x, y: c.pos.y + 1.65, z: c.pos.z }, { x: pl.pos.x, y: pl.pos.y + 1.55, z: pl.pos.z });
    const hostile = w.level >= 3 || G.time.t - pl.lastShot < 6;
    const stopAt = hostile ? 10 : 1.6;
    let speed = 0;
    if (pl.alive && (d > stopAt || !los)) speed = d > 6 ? 4.8 : 2.4;
    o.speed += (speed - o.speed) * Math.min(1, dt * 8);
    if (o.speed > 0.05) {
      circ.x = c.pos.x + Math.sin(c.heading) * o.speed * dt; circ.z = c.pos.z + Math.cos(c.heading) * o.speed * dt;
      G.collision.resolveCircle(circ, 0.35, { y: c.pos.y, height: 1.8 }); c.pos.x = circ.x; c.pos.z = circ.z;
    }
    c.pos.y += (G.groundY(c.pos.x, c.pos.z) - c.pos.y) * Math.min(1, dt * 15);
    const aiming = los && d < 30;
    c.setMotion({ speed: o.speed, strafe: 0, aiming, pitch: Math.atan2(pl.pos.y + 1.2 - (c.pos.y + 1.5), Math.max(1, d)) });
    if (!pl.alive) return;
    if (hostile && aiming && G.time.t > o.fireAt) {
      o.fireAt = G.time.t + 0.7 + rng() * 0.7;
      const m = c.muzzle(new THREE.Vector3()); tmp.set(pl.pos.x, pl.pos.y + 1.2, pl.pos.z);
      const hitChance = pl.mode === 'car' ? 0.12 : clamp(0.5 - d * 0.012, 0.12, 0.45);
      const hit = rng() < hitChance;
      if (!hit) tmp.x += (rng() - 0.5) * 2.4, tmp.y += (rng() - 0.3) * 1.6, tmp.z += (rng() - 0.5) * 2.4;
      const dir = new THREE.Vector3().subVectors(tmp, m).normalize();
      c.play('shoot'); G.fx?.muzzleFlash(m, dir); G.fx?.tracer(m, tmp.clone());
      G.events.emit('shot', { pos: m, dir, by: 'cop' });
      if (hit) pl.damage(14, o);
    }
    // Arrest: an officer right beside a player who is on foot and not fighting.
    if (pl.mode === 'foot' && !hostile && d < 2.3) { o.arrestT += dt; if (o.arrestT > 1.2) world.mission.fail('arrested'); } else o.arrestT = Math.max(0, o.arrestT - dt);
  }

  return {
    units, officers,
    get pinned() { return pinned; },
    eyes() {
      const e = [];
      for (const u of units) if (u.state !== 'leave') e.push({ x: u.v.pos.x, y: up(u.v.pos.x, u.v.pos.z, 1.7), z: u.v.pos.z });
      for (const o of officers) if (o.alive) e.push({ x: o.char.pos.x, y: o.char.pos.y + 1.6, z: o.char.pos.z });
      return e;
    },
    update(dt) {
      const w = world.wanted;
      if (w.level > 0 && world.mission.live) {
        spawnCooldown -= dt;
        if (units.filter((u) => u.state !== 'leave').length < w.desiredUnits() && spawnCooldown <= 0) { if (spawnUnit()) spawnCooldown = units.length <= 1 ? 2.5 : 7; else spawnCooldown = 1; }
      } else spawnCooldown = 5;
      for (const u of [...units]) updateUnit(u, dt);
      for (const o of [...officers]) updateOfficer(o, dt);
      // Boxed in: stopped in a car with police right on top of you.
      const pl = world.player;
      if (w.level > 0 && pl.mode === 'car' && Math.abs(pl.vehicle.speed) < 1.2) {
        const close = units.some((u) => u.state !== 'leave' && Math.hypot(u.v.pos.x - pl.pos.x, u.v.pos.z - pl.pos.z) < 5.5 && Math.abs(u.v.speed) < 2);
        arrestCar = close && w.seen ? arrestCar + dt : Math.max(0, arrestCar - dt * 2);
        if (arrestCar > 3.5) world.mission.fail('arrested');
      } else arrestCar = 0;
    },
    clear() { for (const u of [...units]) removeUnit(u); },
  };
}
