'use strict';
/* Cerveau des bots : butiner, fuir la tempête, viser, bâtir, se soigner. */
const DIFFS = {
  facile: { n: 'Mousse', err: .075, react: .95, build: .25, dmg: .55, view: 55 },
  normal: { n: 'Matelot', err: .045, react: .55, build: .55, dmg: .75, view: 75 },
  difficile: { n: 'Capitaine', err: .024, react: .28, build: .9, dmg: 1, view: 95 }
};
class Bot extends Actor {
  constructor(i) {
    super(i, false); this.think = rand(.3); this.goal = null; this.enemy = null; this.seen = 0; this.strafe = 1; this.strafeT = 0; this.stuck = 0; this.chk = 0; this.last = V3(); this.err = V3(); this.dodge = 0; this.buildCd = 0;
    this.mats.bois = 60 + rand(80) | 0; this.mats.pierre = rand(50) | 0; this.brave = rand(.6, 1.3); this.jumpAt = rand(.08, .92); this.poi = pick(POIS); this.land = V3(this.poi.x + rand(-22, 22), 0, this.poi.z + rand(-22, 22));
    if (i % 4 === 0) { const a = rand(TAU), r = rand(40, 130); this.land.set(Math.cos(a) * r, 0, Math.sin(a) * r); }
  }
  see() {
    const D = G.diff, me = this.eye(); let best = null, bs = Infinity;
    for (const a of G.actors) {
      if (a === this || !a.alive || a.mode === 'plane') continue;
      const d = this.pos.distanceTo(a.pos); if (d > D.view + 15) continue;
      const loud = G.time - a.lastShot < 1.2 ? 1.25 : a.crouch ? .6 : 1; if (d > D.view * loud * (a.isPlayer ? 1 : .62)) continue; // les bots se cherchent moins entre eux
      const ang = Math.abs(angDiff(Math.atan2(-(a.pos.x - this.pos.x), -(a.pos.z - this.pos.z)), this.yaw));
      if (ang > 1.5 && d > 10 && !(this.lastSrc === a && G.time - this.lastHurt < 4)) continue;
      const score = d * (a === this.enemy ? .65 : 1); if (score >= bs) continue;
      const t = a.eye(); t.y -= .35; if (World.sees(me, t, this)) continue; best = a; bs = score;
    }
    if (best) { if (best !== this.enemy) { this.enemy = best; this.seen = 0; } this.visible = true; this.lastPos = best.pos.clone(); this.lostAt = G.time; }
    else {
      this.visible = false;
      if (this.lastSrc && this.lastSrc.alive && G.time - this.lastHurt < 2 && !this.enemy) { this.enemy = this.lastSrc; this.lastPos = this.lastSrc.pos.clone(); this.lostAt = G.time; this.seen = 0; }
      if (this.enemy && (!this.enemy.alive || G.time - this.lostAt > 6)) this.enemy = null;
    }
  }
  armed() { return this.slots.some(Boolean); }
  bestSlot(d) { let b = 0, s = -1; this.slots.forEach((w, i) => { if (!w) return; const W = WEAPONS[w.id], v = (1.6 + w.rar * .25) - Math.min(1.5, Math.abs(d - W.ideal) / (W.ideal + 6)) - (d > W.range * .8 ? 2 : 0) - (w.id === 'fusee' && d < 7 ? 2 : 0) + (this.cur === i + 1 ? .25 : 0); if (v > s) { s = v; b = i + 1; } }); return b || this.slots.findIndex(Boolean) + 1; }
  choose() {
    const Z = Storm, out = dist2(this.pos, Z.next) > Z.next.r - 4 && Z.live, urgent = Z.outside(this.pos) || (out && Z.timeLeft() < dist2(this.pos, Z.next) / 5 + 6);
    if (urgent) { const a = Math.atan2(this.pos.z - Z.next.z, this.pos.x - Z.next.x) + rand(-.5, .5), r = Z.next.r * rand(.1, .65); this.goal = { x: Z.next.x + Math.cos(a) * r, z: Z.next.z + Math.sin(a) * r, why: 'zone' }; return; }
    const filled = this.slots.filter(Boolean).length; let best = null, bs = this.armed() ? 45 : 110;
    if (filled < 3 || Math.random() < .3) {
      for (const c of Loot.crates) { if (c.sky && c.pos.y > c.gy + 1) continue; if (c.by && c.by !== this && c.by.alive && c.by.goal?.o === c) continue; const d = dist2(c.pos, this.pos) + Math.abs(c.pos.y - this.pos.y) * 5; if (d < bs && !Z.outside(c.pos)) { bs = d; best = c; } }
      if (filled < 2) for (const o of Loot.items) if (o.type === 'weapon' && G.time - o.born > 1) { const d = (dist2(o.pos, this.pos) + Math.abs(o.pos.y - this.pos.y) * 5) * .8; if (d < bs && !Z.outside(o.pos)) { bs = d; best = o; } }
    }
    if (best && !(this.skip && this.skip.has(best))) { best.by = this; this.goal = { x: best.pos.x, z: best.pos.z, o: best, why: 'butin' }; return; }
    const a = rand(TAU), r = Z.next.r * Math.sqrt(Math.random()) * .85, near = Math.random() < .5 && Z.next.r > 60 ? POIS.filter(p => dist2(p, Z.next) < Z.next.r) : [];
    const q = near.length ? pick(near) : { x: Z.next.x + Math.cos(a) * r, z: Z.next.z + Math.sin(a) * r }; this.goal = { x: q.x + rand(-9, 9), z: q.z + rand(-9, 9), why: 'ronde' };
  }
  /* Écarte la direction voulue des obstacles proches. */
  steer(wx, wz) {
    const o = V3(this.pos.x, this.pos.y + .8, this.pos.z), a0 = Math.atan2(wz, wx);
    for (const da of [0, .55, -.55, 1.1, -1.1]) {
      const a = a0 + da * this.side, d = V3(Math.cos(a), .12, Math.sin(a)), h = World.ray(o, d, 2.3, { ignore: this, actors: false });
      if (h.none || h.terrain || h.solid.t === 'ramp') { const X = Math.cos(a), Z = Math.sin(a); if (World.height(this.pos.x + X * 4, this.pos.z + Z * 4) < SEA - .5 && this.pos.y > SEA) continue; return [X, Z]; }
      if (da === 0) this.front = h.solid;
    }
    return [wx, wz];
  }
  side = Math.random() < .5 ? 1 : -1;

  tick(dt) {
    if (!this.alive) return;
    if (this.mode === 'plane') { this.pos.copy(G.plane.position); if (G.planeT > this.jumpAt) { this.mode = 'fall'; this.vel.set(0, -4, 0); this.pos.y -= 2; } super.tick(dt); return; }
    if (this.mode !== 'ground') {
      const dx = this.land.x - this.pos.x, dz = this.land.z - this.pos.z, d = Math.hypot(dx, dz) || 1, k = Math.min(1, d / 6);
      this.yaw += angDiff(Math.atan2(-dx, -dz), this.yaw) * Math.min(1, dt * 3); this.move(dx / d * k, dz / d * k, 0, false, dt); super.tick(dt); return;
    }
    const D = G.diff; this.buildCd -= dt; this.dodge -= dt; this.strafeT -= dt;
    if ((this.think -= dt) <= 0) {
      this.think = rand(.18, .32); this.see();
      if (!this.enemy) {
        if (this.goal?.o?.gone) this.goal = null;
        if (!this.goal || (this.goal.why === 'zone' && dist2(this.goal, Storm.next) > Storm.next.r) || (this.goal.why !== 'zone' && (Storm.outside(this.pos) || Math.random() < .04))) this.choose();
        if (G.time - this.lastHurt > 3 && !this.healing) { if (this.hp < 65 && this.startHeal('sardines')); else if (this.shield < 55) this.startHeal('thermos'); }
        const w = this.weapon; if (w && w.mag < WEAPONS[w.id].mag * .6) this.reload();
      }
      for (const o of Loot.items) if (dist2(o.pos, this.pos) < 1.7 && Math.abs(o.pos.y - this.pos.y) < 1.6) { if (o.type === 'weapon' && (this.slots.every(Boolean) || G.time - o.born < .6)) continue; if (this.pickup(o)) break; }
      for (const c of Loot.crates) if (dist2(c.pos, this.pos) < 2.1 && Math.abs(c.pos.y - this.pos.y) < 1.8) { Loot.open(c); break; }
    }
    let wx = 0, wz = 0, sp = 5.6, jump = false, wantYaw = this.yaw, wantPitch = 0; const e = this.enemy;
    if (e && this.armed()) {
      const tp = this.visible ? e.pos : this.lastPos, dx = tp.x - this.pos.x, dz = tp.z - this.pos.z, d = Math.hypot(dx, dz) || .01; this.seen = this.visible ? this.seen + dt : Math.max(0, this.seen - dt);
      if (!this.reloading || !this.weapon) this.equip(this.bestSlot(d));
      const w = this.weapon, W = WEAPONS[w.id], ty = tp.y + (e.height || 1.85) * .62 - (this.pos.y + this.height - .5);
      wantYaw = Math.atan2(-dx, -dz); wantPitch = Math.atan2(ty, d);
      if (this.strafeT <= 0) { this.strafe = pick([1, -1, 1, -1, 0]); this.strafeT = rand(.5, 1.5); if (Math.random() < .22 && d < 25) jump = true; }
      const gap = this.visible ? clamp((d - W.ideal) / 6, -.7, 1) : .9, hurtLow = this.hp + this.shield < 45 && d > 8;
      wx = dx / d * gap - dz / d * this.strafe * .8; wz = dz / d * gap + dx / d * this.strafe * .8; sp = 5; if (hurtLow) { wx = -dx / d; wz = -dz / d; sp = 6.2; }
      if (this.front && !this.visible && d > 4) sp = 6;
      if (Storm.live && dist2(this.pos, Storm.cur) > Storm.cur.r - 7) { const X = Storm.next.x - this.pos.x, Z = Storm.next.z - this.pos.z, q = Math.hypot(X, Z) || 1; wx = X / q; wz = Z / q; sp = 6.8; } // la tempête passe avant le combat
      // riposte en bâtissant
      if (this.buildCd <= 0 && this.grounded) {
        if (G.time - this.lastHurt < .5 && Math.random() < D.build) { const yaw = this.lastSrc ? Math.atan2(-(this.lastSrc.pos.x - this.pos.x), -(this.lastSrc.pos.z - this.pos.z)) : wantYaw; if (d > 6) { Build.tryPlace(this, 'wall', yaw, 0); if (Math.random() < D.build * .7) G.after(.25, () => this.alive && Build.tryPlace(this, 'ramp', yaw, 0)); if (this.hp < 60 && Math.random() < D.build) { [1, -1, 2].forEach((q, i) => G.after(.15 + i * .15, () => this.alive && Build.tryPlace(this, 'wall', yaw + q * Math.PI / 2, 0))); if (!this.startHeal('thermos')) this.startHeal('sardines'); } } this.buildCd = rand(1.5, 4) / (.4 + D.build); }
        else if (tp.y > this.pos.y + 2.4 && d < 32 && d > 3 && Math.random() < D.build * .6) { Build.tryPlace(this, 'ramp', wantYaw, 0); this.buildCd = .42; wx = dx / d; wz = dz / d; }
        else this.buildCd = .15;
      }
      const turn = angDiff(wantYaw, this.yaw), aimed = Math.abs(turn) < .16;
      if (w.mag <= 0) this.reload();
      const block = this.visible ? null : d < 30 && Math.random() < .03 ? 1 : null; // tire parfois sur l'abri
      if ((this.visible && this.seen > D.react || block) && aimed && this.cool <= 0 && !this.reloading && !this.healing && w.mag > 0 && d < W.range) {
        const er = D.err * (1.5 - Math.min(.8, this.seen * .16)) * (1 + Math.hypot(e.vel.x, e.vel.z) * .05) * (e.isPlayer ? 1 : 1.5), m = this.muzzle();
        const lead = W.boom ? d / 48 : 0, aim = V3(tp.x + e.vel.x * lead, tp.y + (W.boom ? .3 : 1.1) * (e.height / 1.85), tp.z + e.vel.z * lead).sub(m).normalize().add(V3(gauss() * er, gauss() * er * .7, gauss() * er)).normalize();
        w.mag--; this.cool = 1 / W.rate * (W.auto ? rand(1.05, 1.5) : rand(1.1, 1.7)); if (W.auto && Math.random() < .12) this.cool += rand(.2, .55); fireWeapon(this, w.id, w.rar, m, aim, m, W.spread);
      }
    } else if (e && !this.armed()) {
      const dx = this.pos.x - e.pos.x, dz = this.pos.z - e.pos.z, d = Math.hypot(dx, dz) || .01;
      if (d < 7) { wx = -dx / d; wz = -dz / d; wantYaw = Math.atan2(-wx, -wz); sp = 6.4; wantPitch = Math.atan2(e.pos.y - this.pos.y, d); if (d < 2.1 && this.cool <= 0) { this.cool = .6; swingTool(this, this.eye(), V3(-dx, e.pos.y - this.pos.y - .3, -dz).normalize(), 2.5); } }
      else { if (!this.goal || this.goal.o?.gone) this.choose(); }
    }
    if (!(e && this.armed()) && !(wx || wz) && this.goal) {
      const dx = this.goal.x - this.pos.x, dz = this.goal.z - this.pos.z, d = Math.hypot(dx, dz);
      if (d < (this.goal.o ? 1 : 3)) {
        if (this.goal.o && !this.goal.o.gone && (this.goal.o.pos.y - this.pos.y > 1.7 || this.pos.y - this.goal.o.pos.y > 1.7)) (this.skip = this.skip || new Set()).add(this.goal.o); // autre étage
        this.goal = null;
      } else { wx = dx / d; wz = dz / d; wantYaw = Math.atan2(-wx, -wz); sp = this.healing ? 2 : this.goal.why === 'zone' ? 7 : 5.8; }
    }
    // obstacles
    this.front = null; const wish = Math.hypot(wx, wz);
    if (wish > .2) {
      if (this.dodge > 0) { const c = Math.cos(1.2 * this.side), s = Math.sin(1.2 * this.side); [wx, wz] = [wx * c - wz * s, wx * s + wz * c]; }
      else { const L = Math.min(1, wish); [wx, wz] = this.steer(wx / wish, wz / wish); wx *= L; wz *= L; }
    }
    if ((this.chk += dt) > .7) {
      if (wish > .4 && dist2(this.last, this.pos) < .7) { this.stuck++; jump = true; if (this.stuck % 2) { this.side *= -1; this.dodge = .6; } if (this.stuck > 9) { this.goal = null; this.stuck = 0; } } else this.stuck = Math.max(0, this.stuck - 1);
      this.last.copy(this.pos); this.chk = 0;
    }
    if (this.stuck >= 2 && this.cool <= 0 && !this.visible && !this.healing) { // force le passage à l'outil
      const c = this.cur; this.cur = 0; const o = V3(this.pos.x, this.pos.y + 1, this.pos.z), g = this.goal || this.lastPos; if (g) swingTool(this, o, V3(g.x - o.x, 0, g.z - o.z).normalize(), 2.4); this.cool = .5; if (this.stuck > 6) this.cur = c;
    }
    if (this.pos.y < SEA - .5) { const d = Math.hypot(this.pos.x, this.pos.z); wx = -this.pos.x / d; wz = -this.pos.z / d; sp = 6; }
    this.yaw += angDiff(wantYaw, this.yaw) * Math.min(1, dt * (e ? 7 : 5)); this.pitch += (wantPitch - this.pitch) * Math.min(1, dt * 7);
    this.move(wx, wz, sp, jump, dt); super.tick(dt);
  }
}
