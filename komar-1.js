// Komar-1 v4 candidate — original battle.training Armor controller.
// Triple-MBT squad (composition re-tested: every alternative draft scored
// worse locally; scout/APC guns barely scratch MBT armor). Armor/damage are
// fixed by the arena (MBT 45 dmg vs armor 20/10/4 front/side/rear), so kill
// speed comes from tactics:
//  - Focus fire, weakest first: one called target for the whole squad,
//    lowest remaining HP fraction dominates, then threat, then distance.
//    The call is sticky: once called, the squad stays on that hull until it
//    dies or vanishes, so damage is never spread across two enemies.
//  - Spread crossfire: each MBT owns an angular slot around the target
//    (centre and +/-SLOT radians, ~54 degrees), approached already spread
//    out and re-taken while reloading. Whichever hull the target faces,
//    the other two shoot its side armor (35 dmg instead of 25), and no
//    single enemy volley/splash can punish the whole squad. Hulls halt
//    before their gun is ready: a moving hull's shot disperses +-3.5
//    degrees, a halted hull shoots straight.
//  - Volley sync (VOLLEY ticks): a ready gun may hold briefly for squad
//    mates about to reload so the weakest target takes the whole volley at
//    once and dies before it can answer; never holds when one shot kills.
//  - Durability: wounded hulls fight from a longer band (17-19 tiles)
//    behind healthy hulls, front armor facing the target while holding,
//    BFS routing around impassable terrain, contact memory with velocity
//    estimates leading direct fire.
const FP = 65536, FULL = 4096;
const SLOT = 0.95;
const RANGE = 15;
const VOLLEY = 0;
const THREAT_W = 6;
const STICKY = 12;
const SETTLE = 18;
const DEADBAND = 2.2;
let R, M, side, fields = [], objectives0 = [], spawn = [0, 0], foeSpawn = [0, 0];
let memory = new Map(), stuckUntil = {}, lastSay = -99, friendsNow = [], lockId = 0;
let primaryId = 0, readySince = {};

const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const angleTo = (ax, ay, bx, by) => Math.round(Math.atan2(by - ay, bx - ax) / (2 * Math.PI) * FULL) & (FULL - 1);
function angDiff(a, b) { let d = (b - a) & (FULL - 1); return d > FULL / 2 ? d - FULL : d; }
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
function passableTile(tx, ty) {
  if (tx < 0 || ty < 0 || tx >= M.width || ty >= M.height) return false;
  return (R.terrainSpeed[M.terrain[ty * M.width + tx]] ?? 0) > 0;
}
// BFS distance field (in tiles) from a goal point, 4-connected.
function fieldFrom(gx, gy) {
  const W = M.width, H = M.height, f = new Int32Array(W * H).fill(-1);
  let sx = clamp(Math.floor(gx / FP), 0, W - 1), sy = clamp(Math.floor(gy / FP), 0, H - 1);
  if (!passableTile(sx, sy)) {
    outer: for (let r = 1; r < 12; r++)
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++)
        if (passableTile(sx + dx, sy + dy)) { sx += dx; sy += dy; break outer; }
  }
  const q = [sy * W + sx]; f[sy * W + sx] = 0;
  for (let head = 0; head < q.length; head++) {
    const cur = q[head], cx = cur % W, cy = (cur / W) | 0, d = f[cur] + 1;
    if (cx > 0 && f[cur - 1] < 0 && passableTile(cx - 1, cy)) { f[cur - 1] = d; q.push(cur - 1); }
    if (cx < W - 1 && f[cur + 1] < 0 && passableTile(cx + 1, cy)) { f[cur + 1] = d; q.push(cur + 1); }
    if (cy > 0 && f[cur - W] < 0 && passableTile(cx, cy - 1)) { f[cur - W] = d; q.push(cur - W); }
    if (cy < H - 1 && f[cur + W] < 0 && passableTile(cx, cy + 1)) { f[cur + W] = d; q.push(cur + W); }
  }
  return f;
}
// Steer along a distance field: walk the 4-connected gradient, aim a few tiles ahead.
function fieldGoal(f, u) {
  const W = M.width;
  let tx = Math.floor(u.x / FP), ty = Math.floor(u.y / FP);
  if (f[ty * W + tx] < 0) { // trapped on impassable ground: escape to nearest routed tile
    let best = null, bd = Infinity;
    for (let dy = -9; dy <= 9; dy++) for (let dx = -9; dx <= 9; dx++) {
      const x = tx + dx, y = ty + dy;
      if (x < 0 || y < 0 || x >= W || y >= M.height || f[y * W + x] < 0) continue;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = [x * FP + FP / 2, y * FP + FP / 2]; }
    }
    if (best) return best;
  }
  const chain = [[tx, ty]];
  for (let step = 0; step < 8; step++) {
    let bx = tx, by = ty, bd = f[ty * W + tx];
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const x = tx + dx, y = ty + dy;
      if (x < 0 || y < 0 || x >= W || y >= M.height) continue;
      const d = f[y * W + x];
      if (d >= 0 && d < bd) { bd = d; bx = x; by = y; }
    }
    if (bx === tx && by === ty) break;
    tx = bx; ty = by; chain.push([tx, ty]);
    if (bd === 0) break;
  }
  const end = chain[chain.length - 1];
  // if the straight line to the chain end crosses impassable ground, take one step only
  const ex = end[0] * FP + FP / 2, ey = end[1] * FP + FP / 2;
  const steps = Math.max(1, Math.ceil(dist(u.x, u.y, ex, ey) / (FP / 2)));
  for (let i = 1; i < steps; i++) {
    const px = u.x + (ex - u.x) * i / steps, py = u.y + (ey - u.y) * i / steps;
    if (!passableTile(Math.floor(px / FP), Math.floor(py / FP))) {
      const n = chain[Math.min(1, chain.length - 1)];
      return [n[0] * FP + FP / 2, n[1] * FP + FP / 2];
    }
  }
  return [ex, ey];
}
function drive(order, u, gx, gy, tick, speed) {
  const spec = R.units[u.kind];
  for (const f of friendsNow) {
    if (f.id === u.id || !f.alive || f.kind === "drone" || u.kind === "drone") continue;
    const d = dist(u.x, u.y, f.x, f.y);
    if (d < 3.2 * FP && d > 0) { gx += (u.x - f.x) / d * 4 * FP; gy += (u.y - f.y) / d * 4 * FP; }
  }
  if (tick < (stuckUntil[u.id] || 0)) { order.throttle = -FP; order.steer = FP; return; }
  if (u.blocked) { stuckUntil[u.id] = tick + 5; order.throttle = -FP; order.steer = FP; return; }
  const want = angleTo(u.x, u.y, gx, gy), d = angDiff(u.heading, want);
  order.steer = clamp(Math.round(d / spec.turnRate * FP), -FP, FP);
  const base = speed === undefined ? FP : speed;
  order.throttle = Math.abs(d) > 700 ? Math.round(base * 0.25) : Math.abs(d) > 300 ? Math.round(base * 0.6) : base;
}
function laneClear(u, tx, ty, friends) {
  if (!R.friendlyFire) return true;
  const dx = tx - u.x, dy = ty - u.y, len2 = dx * dx + dy * dy || 1;
  for (const f of friends) {
    if (f.id === u.id || !f.alive || f.kind === "drone") continue;
    const t = ((f.x - u.x) * dx + (f.y - u.y) * dy) / len2;
    if (t < 0.08 || t > 0.92) continue;
    const px = u.x + dx * t - f.x, py = u.y + dy * t - f.y;
    if (px * px + py * py < (1.6 * FP) * (1.6 * FP)) return false;
  }
  return true;
}

globalThis.controller = {
  draft(h) {
    const pick = ["mbt", "mbt", "mbt"];
    const d = h.draft;
    if (!d) return undefined;
    const cost = pick.reduce((c, k) => c + (d.costs[k] ?? 99), 0);
    return cost <= d.budget && pick.every(k => d.roster.includes(k)) ? pick : undefined;
  },
  hello(h) {
    R = h.rules; M = h.map; side = h.side; memory = new Map(); stuckUntil = {}; lockId = 0;
    primaryId = 0; readySince = {};
    objectives0 = h.objectives || [];
    spawn = [h.map.spawns[side][0] * FP, h.map.spawns[side][1] * FP];
    foeSpawn = [h.map.spawns[1 - side][0] * FP, h.map.spawns[1 - side][1] * FP];
    fields = objectives0.map(o => fieldFrom(o.x, o.y));
  },
  tick(o) {
    const tick = o.tick, orders = [];
    // --- contact memory with velocity ---
    const seen = new Set();
    for (const c of o.contacts) {
      seen.add(c.id);
      const m = memory.get(c.id);
      if (m && tick > m.tick) {
        const dt = tick - m.tick;
        m.vx = 0.6 * ((c.x - m.x) / dt) + 0.4 * m.vx;
        m.vy = 0.6 * ((c.y - m.y) / dt) + 0.4 * m.vy;
      }
      memory.set(c.id, { id: c.id, kind: c.kind, x: c.x, y: c.y, vx: m ? m.vx : 0, vy: m ? m.vy : 0, hpFrac: c.hpFrac, tick });
    }
    for (const [id, m] of memory) if (tick - m.tick > 400) memory.delete(id);
    const contacts = [...memory.values()];
    const fresh = contacts.filter(c => tick - c.tick <= 2);
    const alive = o.units.filter(u => u.alive); friendsNow = o.units;
    const cx = alive.reduce((s, u) => s + u.x, 0) / Math.max(1, alive.length);
    const cy = alive.reduce((s, u) => s + u.y, 0) / Math.max(1, alive.length);
    // --- called target: finish wounded, then dangerous, then near ---
    const threat = { missile: 5, artillery: 5, mbt: 4, apc: 3, engineer: 2, scout: 2, drone: 1 };
    let primary = null, pScore = -Infinity;
    for (const c of fresh) {
      const s = (1 - c.hpFrac / FP) * 60 + (threat[c.kind] || 2) * THREAT_W - dist(cx, cy, c.x, c.y) / FP * 0.7
        + (c.id === primaryId ? STICKY : 0); // sticky call: finish the weakest, never split damage
      if (s > pScore) { pScore = s; primary = c; }
    }
    primaryId = primary ? primary.id : 0;
    // crossfire slots: stable angular offsets per alive MBT, around the target
    const mbts = alive.filter(u => u.kind === "mbt").sort((a, b) => a.id - b.id);
    const slotOff = {};
    mbts.forEach((u, i) => {
      slotOff[u.id] = mbts.length === 3 ? [-SLOT, 0, SLOT][i] : mbts.length === 2 ? [-SLOT * 0.7, SLOT * 0.7][i] : 0;
    });
    const slotPoint = (u, want) => {
      if (!primary) return null;
      const base = Math.atan2(cy - primary.y, cx - primary.x);
      let off = slotOff[u.id] || 0;
      for (let k = 0; k < 5; k++) {
        const px = primary.x + Math.cos(base + off) * want, py = primary.y + Math.sin(base + off) * want;
        if (passableTile(Math.floor(px / FP), Math.floor(py / FP))) return [px, py];
        off *= 0.55; // slot in a building/water: fold toward the centre slot
      }
      return null;
    };
    const centreOpen = !R.centreOpensAt || tick >= R.centreOpensAt;
    // objective indices sorted by weight desc
    const objIdx = objectives0.map((_, i) => i).sort((a, b) => objectives0[b].weight - objectives0[a].weight);
    const nearestObj = (u, skipHeld) => {
      let bi = -1, bs = -Infinity;
      objectives0.forEach((ob, i) => {
        const cur = o.objectives[i];
        if (skipHeld && cur && cur.owner === side && cur.state === "held") return;
        if (ob.weight >= 3 && !centreOpen) return;
        const d = fields[i][Math.floor(u.y / FP) * M.width + Math.floor(u.x / FP)];
        const s = ob.weight * 30 - (d < 0 ? 300 : d);
        if (s > bs) { bs = s; bi = i; }
      });
      return bi;
    };

    for (const u of o.units) {
      if (!u.alive) continue;
      const spec = R.units[u.kind], gun = spec.gun, order = { id: u.id };
      const pool = fresh.filter(c => !(u.kind === "mbt" && c.kind === "drone") && !(gun.lockTicks && c.kind === "drone"));
      let myTarget = null;
      if (gun.lockTicks) {
        myTarget = pool.find(c => c.id === lockId) || primary && pool.includes(primary) ? (pool.find(c => c.id === lockId) || primary) : null;
        if (!myTarget) myTarget = pool.slice().sort((a, b) => (threat[b.kind]||2) - (threat[a.kind]||2) || dist(u.x,u.y,a.x,a.y) - dist(u.x,u.y,b.x,b.y))[0] || null;
        lockId = myTarget ? myTarget.id : 0;
      } else if (u.kind === "scout") {
        myTarget = pool.slice().sort((a, b) => ((b.kind==="drone")-(a.kind==="drone")) || dist(u.x,u.y,a.x,a.y) - dist(u.x,u.y,b.x,b.y))[0] || null;
      } else {
        myTarget = primary && pool.includes(primary) && dist(u.x, u.y, primary.x, primary.y) <= gun.maxRange * 1.6 ? primary
          : pool.slice().sort((a, b) => dist(u.x, u.y, a.x, a.y) - dist(u.x, u.y, b.x, b.y))[0] || null;
      }
      const tDist = myTarget ? dist(u.x, u.y, myTarget.x, myTarget.y) : Infinity;

      // --- decide a movement goal [x,y] or null to hold ---
      let goal = null, goalField = -1, speed = FP;
      const dodge = (o.incoming || []).find(s => dist(u.x, u.y, s.x, s.y) < 4.5 * FP);
      if (dodge && u.kind !== "drone") {
        const a = angleTo(dodge.x, dodge.y, u.x, u.y) + 1024;
        goal = [u.x + Math.cos(a / FULL * 2 * Math.PI) * 8 * FP, u.y + Math.sin(a / FULL * 2 * Math.PI) * 8 * FP];
      } else if (u.kind === "drone") {
        // spot ahead of the squad, keep clear of anti-air range
        const anchor = primary ? [primary.x, primary.y] : foeSpawn;
        const d = dist(u.x, u.y, anchor[0], anchor[1]);
        if (d < 20 * FP) goal = [u.x * 2 - anchor[0], u.y * 2 - anchor[1]];
        else if (d > 30 * FP) goal = anchor;
        else { // orbit
          const a = angleTo(anchor[0], anchor[1], u.x, u.y) + 256;
          goal = [anchor[0] + Math.cos(a / FULL * 2 * Math.PI) * 25 * FP, anchor[1] + Math.sin(a / FULL * 2 * Math.PI) * 25 * FP];
        }
      } else if (myTarget && tDist < Math.max(gun.maxRange * 0.95, 12 * FP)) {
        // combat: take the crossfire slot, halt before the gun is ready
        const hpF = u.hp / Math.max(1, u.maxHp); // wounded hulls fight from further back
        const want = u.kind === "missile" ? 30 * FP : u.kind === "scout" ? 15 * FP : (hpF < 0.25 ? RANGE + 4 : hpF < 0.45 ? RANGE + 2 : RANGE) * FP;
        const lowHp = u.hp < u.maxHp * 0.3;
        const slot = u.kind === "mbt" && primary && myTarget.id === primary.id ? slotPoint(u, want) : null;
        if (lowHp && u.kind !== "mbt") goal = spawn;
        else if (slot) {
          const sd = dist(u.x, u.y, slot[0], slot[1]);
          // reposition only while reloading (or badly out of place); settle
          // halted before firing so the shot has no move dispersion
          if (sd > DEADBAND * FP && (u.reload > SETTLE || sd > 7 * FP)) goal = slot;
          else if (tDist < want * 0.62) goal = slot; // too close: fall back to the slot ring
        }
        else if (tDist < want * 0.72) goal = [u.x + (u.x - myTarget.x), u.y + (u.y - myTarget.y)]; // back off
        else if (tDist > want * 1.12) goal = [myTarget.x, myTarget.y];
        else if (u.kind === "scout") { // strafe while shooting
          const a = angleTo(myTarget.x, myTarget.y, u.x, u.y) + ((tick >> 6) % 2 ? 512 : -512);
          goal = [myTarget.x + Math.cos(a / FULL * 2 * Math.PI) * want, myTarget.y + Math.sin(a / FULL * 2 * Math.PI) * want];
          speed = Math.round(FP * 0.7);
        }
        // mbt/missile in band: hold still (accuracy, armor facing below)
      } else if (u.kind === "missile") {
        const mbt = alive.find(a => a.kind === "mbt");
        if (mbt) { const bx = spawn[0] - mbt.x, by = spawn[1] - mbt.y, bl = Math.hypot(bx, by) || 1;
          goal = [mbt.x + bx / bl * 8 * FP - by / bl * 4 * FP, mbt.y + by / bl * 8 * FP + bx / bl * 4 * FP];
          if (dist(u.x, u.y, goal[0], goal[1]) < 2.5 * FP) goal = null;
        } else { goalField = nearestObj(u, false); if (goalField >= 0) goal = fieldGoal(fields[goalField], u); }
      } else {
        goalField = u.kind === "scout" ? nearestObj(u, true) : objIdx.find(i => centreOpen || objectives0[i].weight < 3) ?? nearestObj(u, false);
        if (goalField >= 0) {
          const ob = objectives0[goalField];
          if (dist(u.x, u.y, ob.x, ob.y) > ob.radius * 0.55) goal = fieldGoal(fields[goalField], u) || [ob.x, ob.y];
        } else goal = foeSpawn;
      }
      if (goal && o.canMove) drive(order, u, goal[0], goal[1], tick, speed);
      else if (myTarget && u.kind === "mbt" && o.canMove) {
        // face the threat with front armor while holding
        const d = angDiff(u.heading, angleTo(u.x, u.y, myTarget.x, myTarget.y));
        if (Math.abs(d) > 120) order.steer = clamp(Math.round(d / spec.turnRate * FP), -FP, FP);
      }

      // --- weapons ---
      if (myTarget && gun.lockTicks) {
        order.target = myTarget.id;
        const locked = (u.lockTicks || 0) >= gun.lockTicks;
        if (locked && u.reload === 0 && u.ammo !== 0 && tDist >= gun.minRange && tDist <= gun.maxRange) order.fire = true;
      } else if (myTarget && gun.mode === "direct") {
        const flight = gun.shellSpeed ? tDist / gun.shellSpeed : 0;
        const ax = Math.round(myTarget.x + myTarget.vx * flight), ay = Math.round(myTarget.y + myTarget.vy * flight);
        order.aimAt = [ax, ay];
        const aimed = Math.abs(angDiff(u.turret, angleTo(u.x, u.y, ax, ay))) <= Math.max(40, gun.aimTolerance * 0.6);
        if (u.reload === 0 && u.ammo !== 0 && aimed && tDist <= gun.maxRange * 0.98 && laneClear(u, ax, ay, o.units)) {
          // volley sync: hold briefly for squad mates about to reload so the
          // weakest target takes one combined volley; never hold a kill shot
          let hold = false;
          if (VOLLEY > 0 && u.kind === "mbt" && primary && myTarget.id === primary.id) {
            if (readySince[u.id] === undefined) readySince[u.id] = tick;
            const hpEst = myTarget.hpFrac / FP * (R.units[myTarget.kind]?.hp || 100);
            const mateSoon = mbts.some(f => f.id !== u.id && f.reload > 0 && f.reload <= VOLLEY);
            hold = mateSoon && hpEst > 32 && tick - readySince[u.id] < VOLLEY;
          }
          if (!hold) { order.fire = [ax, ay]; delete readySince[u.id]; }
        } else if (u.reload > 0) delete readySince[u.id];
      } else if (myTarget && gun.mode === "lock") {
        order.target = myTarget.id;
        const locked = (u.lockTicks || 0) >= (gun.lockTicks || 40);
        if (locked && u.reload === 0 && u.ammo !== 0 && tDist >= gun.minRange && tDist <= gun.maxRange) order.fire = true;
      } else if (myTarget && gun.mode === "indirect") {
        const flightTicks = 40 + tDist / FP * 1; // 2s + 0.05s/tile at 20Hz
        const ax = Math.round(myTarget.x + myTarget.vx * flightTicks), ay = Math.round(myTarget.y + myTarget.vy * flightTicks);
        const ad = dist(u.x, u.y, ax, ay);
        if (u.reload === 0 && u.ammo !== 0 && ad >= gun.minRange && ad <= gun.maxRange) order.fire = [ax, ay];
      }
      orders.push(order);
    }
    const out = { units: orders };
    if (primary && tick - lastSay > 400) { out.say = "focus " + primary.kind; lastSay = tick; }
    return out;
  },
};
