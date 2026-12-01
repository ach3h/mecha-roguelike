// v0.2 · 左右手武器运行时：7 种 fireMode（auto / shotgun / beam / spinup / lockon / melee / guard），数值全部来自 docs/parts_catalog.json
// 每只手一个状态机 p.arms[hand]；输入为 trig = { down, pressed, released }（桌面 LMB=左 RMB=右，联动模式 LMB=双手远程；触屏右摇杆自动开火）
import { WORLD } from './config.js';
import { HANDS } from './parts.js';

const TAU = Math.PI * 2, D2R = Math.PI / 180;
const rand = (a, b) => a + Math.random() * (b - a);
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const RANGED = new Set(['auto', 'shotgun', 'beam', 'spinup', 'lockon']);
export const AUTO_TOUCH = new Set(['auto', 'shotgun', 'beam', 'spinup']);

export function newArmState(part, hand, other) {
  const s = part?.stats || {};
  const A = { cd: 0, heat: 0, over: 0, coolT: 0, spin: 0, ramp: 0, relT: 9, recoil: 0, swing: 0, beam: null, locks: [], lockT: 0, holdT: 0, firing: false,
    combo: 0, stage: -1, stT: 0, phase: '', hit: new Set(), idleT: 9, guard: false, pressT: 0, guardHp: s.guardHp || 0, guardMax: s.guardHp || 0, guardT: 9, broken: 0, raiseAt: -9, bashT: 0, bashCd: 0, pulse: 0 };
  // 双持同型连射：左右交替出膛（相位差 0.5 / fireRate）
  if (other && other.id === part?.id && part.fireMode === 'auto' && hand === 'left_arm') A.cd = 0.5 / (s.fireRate || 8);
  return A;
}

export const WeaponMixin = {
  /** 武器级倍率：零件词缀 × 低血过载 × 时间减速 × 无人机集火等 */
  wMul(p, part) {
    const red = p.redline ? (p.st.passiveDef?.effect || {}) : null;
    return {
      dmg: (1 + (part.mods.dmgMul || 0)) * (red ? red.dmgMul || 1 : 1),
      rate: (1 + (part.mods.fireRateMul || 0)) * (red ? red.fireRateMul || 1 : 1) * (this.chronoT > 0 ? (p.equip.head.stats.playerFireRateMul || 1.25) : 1),
      heat: p.overloadT > 0 ? 0.5 : 1,
    };
  },
  armMuzzle(p, hand) {
    const P = p.parts[hand], A = p.arms[hand], m = P?.muzzle || [11.5, hand === 'left_arm' ? -7.25 : 7.25, 2.75];
    const a = p.aim + (A?.swing || 0), c = Math.cos(a), s = Math.sin(a), fx = m[0] - (A?.recoil || 0), fy = m[1];
    return [p.x + c * fx - s * fy, p.y + s * fx + c * fy, p.z + p.hoverZ + (p.upperZ ?? 11) + m[2]];
  },
  spreadMul(p) { return (p.brace ? 0.6 : 1) * (1.15 - 0.15 * Math.min(1.7, p.st.stability)); },
  tel(key, n = 1) { const T = this.telemetry; T[key] = (T[key] || 0) + n; },

  updateArms(p, dt, trig) {
    p.moveMul = 1;
    for (const hand of HANDS) {
      const part = p.equip[hand], A = p.arms[hand]; if (!part || !A) continue;
      const t = trig[hand] || {};
      A.recoil *= Math.exp(-dt * 16); A.pulse = Math.max(0, A.pulse - dt);
      if (A.phase === '') A.swing *= Math.exp(-dt * 10);
      const M = this.wMul(p, part), s = part.stats;
      A.cd -= dt * M.rate; if (A.cd < -0.05) A.cd = 0;
      // 热量：overheat 锁定期间冷却到 0，否则停火 coolDelay 后冷却
      if (A.over > 0) { A.over -= dt; A.heat = Math.max(0, A.heat - (s.heatMax || 100) / (s.overheatLock || 1.5) * dt); if (A.over <= 0) { A.over = 0; A.heat = 0; } }
      else if (!A.firing) { A.coolT += dt; if (A.coolT > (s.coolDelay ?? 0.3)) A.heat = Math.max(0, A.heat - (s.coolPerSec || 50) * dt); }
      A.firing = false; A.beam = null;
      switch (part.fireMode) {
        case 'auto': if (t.down && A.cd <= 0) { this.fireBolt(p, hand, part, M); A.cd += 1 / s.fireRate; } break;
        case 'shotgun': if (t.down && A.cd <= 0) { this.fireShotgun(p, hand, part, M); A.cd += 1 / s.fireRate; } break;
        case 'beam': this.updateBeam(p, hand, part, A, t, dt, M); break;
        case 'spinup': this.updateSpin(p, hand, part, A, t, dt, M); break;
        case 'lockon': this.updateLockon(p, hand, part, A, t, dt, M); break;
        case 'melee': this.updateMelee(p, hand, part, A, t, dt, M); break;
        case 'guard': this.updateGuard(p, hand, part, A, t, dt, M); break;
      }
      if (A.firing) A.coolT = 0;
    }
  },
  addHeat(A, s, amt) { A.heat += amt; if (A.heat >= (s.heatMax || 100)) { A.heat = s.heatMax || 100; A.over = s.overheatLock || 1.5; this.sfx.overheat?.(); this.tel('overheats'); } },

  // ---------------- auto · 脉冲步枪 ----------------
  bullet(p, hand, part, M, mx, my, mz, ang, speed, life, dmg, kb, extra = {}) {
    const [tx, ty, tz] = this.aimWorld, dist = Math.max(40, Math.hypot(tx - mx, ty - my));
    const vz = Math.max(-420, Math.min(140, ((tz - mz) / dist) * speed));
    const b = { x: mx, y: my, z: mz, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, vz, life, dmg: dmg * M.dmg, kb, enemy: false, col: p.pal.bullet, hand,
      pierce: part.mods.pierce || 0, burn: part.mods.burnDps ? [part.mods.burnDps, part.mods.burnTime || 3] : null, crit: part.mods.critChance || 0, ...extra };
    this.bullets.push(b); return b;
  },
  fireBolt(p, hand, part, M) {
    const s = part.stats, A = p.arms[hand], [mx, my, mz] = this.armMuzzle(p, hand), [tx, ty] = this.aimWorld;
    const base = Math.atan2(ty - my, tx - mx), spr = (p.grounded ? s.spreadDeg : s.airSpreadDeg ?? s.spreadDeg) * D2R * this.spreadMul(p);
    const n = 1 + (part.mods.projectiles || 0);
    for (let i = 0; i < n; i++) this.bullet(p, hand, part, M, mx, my, mz, base + rand(-spr, spr) + (i - (n - 1) / 2) * 0.06, s.projSpeed, s.range / s.projSpeed, s.dmg, s.knockback, { kind: 'bolt' });
    A.recoil = part.def.behavior.feel?.recoilUpper ?? 1.5;
    this.muzzleFx(p, hand, base, 3, 0.06); this.ejectCasing(p, hand, mx, my, mz, false);
    this.kickWorld(-Math.cos(base), -Math.sin(base), 0.4); this.cam.shake(part.def.behavior.feel?.shake ?? 0.04);
    this.sfx.gun(); this.tel('shots_' + hand); this.tel('mode_auto');
  },
  // ---------------- shotgun · 霰弹炮 ----------------
  fireShotgun(p, hand, part, M) {
    const s = part.stats, A = p.arms[hand], B = part.def.behavior, [mx, my, mz] = this.armMuzzle(p, hand), [tx, ty] = this.aimWorld;
    const base = Math.atan2(ty - my, tx - mx), fan = (p.diving ? B.dive?.fanDegWhileDiving ?? 15 : s.spreadDeg) * D2R * this.spreadMul(p);
    const n = s.pellets + (part.mods.projectiles || 0), shot = ++this.shotSeq, jit = B.projectile?.speedJitter ?? 0.12;
    for (let i = 0; i < n; i++) {
      const ang = base + (n > 1 ? (i / (n - 1) - 0.5) * fan : 0) + rand(-0.02, 0.02), sp = s.projSpeed * (1 + rand(-jit, jit));
      this.bullet(p, hand, part, M, mx, my, mz, ang, sp, (B.projectile?.life ?? s.range / s.projSpeed) * rand(0.92, 1.05), s.dmg, s.knockbackPerPellet,
        { kind: 'pellet', pellet: true, shot, kbCap: s.knockbackCap, ox: mx, oy: my, falloff: [s.falloffStart, s.range, s.falloffMin] });
    }
    // 自身后坐：沿瞄准反方向推机体（÷ 稳定度，空中 ×1.5）
    const push = s.selfRecoil / Math.max(0.5, p.st.stability) * (p.grounded ? 1 : 1.5) * (p.brace ? 0 : 1);
    p.vx -= Math.cos(base) * push; p.vy -= Math.sin(base) * push;
    A.recoil = B.feel?.recoilUpper ?? 4;
    this.muzzleFx(p, hand, base, 4.8, 0.09, 6);
    for (let i = 0; i < 4; i++) this.p({ type: 'smoke', x: mx, y: my, z: mz, vx: Math.cos(base) * rand(30, 80), vy: Math.sin(base) * rand(30, 80), vz: rand(5, 20), size: rand(4, 7), life: rand(0.3, 0.5), drag: 4, col: '170,165,150', alpha: 0.4 });
    this.ejectCasing(p, hand, mx, my, mz, true);
    this.kickWorld(-Math.cos(base), -Math.sin(base), 1.1); this.cam.shake(B.feel?.shake ?? 0.22); this.freeze(B.feel?.hitstop ?? 0.035 * 0.5);
    this.sfx.shotgun?.(); this.tel('shots_' + hand); this.tel('mode_shotgun');
  },
  muzzleFx(p, hand, ang, size, life, sparks = 2) {
    const [mx, my, mz] = this.armMuzzle(p, hand);
    this.p({ type: 'flash', x: mx, y: my, z: mz, ang, size, life, row: p.row, hand });
    for (let i = 0; i < sparks; i++) this.p({ type: 'spark', x: mx, y: my, z: mz, vx: Math.cos(ang + rand(-0.5, 0.5)) * 240, vy: Math.sin(ang + rand(-0.5, 0.5)) * 240, vz: rand(-20, 60), life: 0.08, g: 0 });
  },
  ejectCasing(p, hand, mx, my, mz, big) {
    const sg = hand === 'left_arm' ? -1 : 1, c = Math.cos(p.aim), s = Math.sin(p.aim), ea = p.aim + sg * Math.PI / 2 + rand(-0.4, 0.4);
    this.p({ type: 'casing', x: mx - c * 8, y: my - s * 8, z: mz, vx: Math.cos(ea) * rand(50, 90) + p.vx * 0.5, vy: Math.sin(ea) * rand(50, 90) + p.vy * 0.5, vz: rand(90, 150), spin: rand(0, TAU), vs: rand(-25, 25), life: rand(1.2, 1.8), g: WORLD.gravity, bounce: 0.45, clink: Math.random() < 0.5, big });
  },

  // ---------------- beam · 长枪光束：升温增伤 / 穿透 3 体 / 过热锁定 ----------------
  updateBeam(p, hand, part, A, t, dt, M) {
    const s = part.stats;
    if (!t.down || A.over > 0) { A.relT += dt; if (A.relT > (part.def.behavior.beam?.rampResetOnRelease ?? 0.25)) A.ramp = 0; return; }
    A.relT = 0; A.firing = true; A.ramp = Math.min(s.rampTime, A.ramp + dt);
    p.moveMul = Math.min(p.moveMul, s.moveMulWhileFiring ?? 1);
    this.addHeat(A, s, s.heatPerSec * dt * M.heat);
    const [mx, my, mz] = this.armMuzzle(p, hand), [tx, ty, tz] = this.aimWorld;
    const L0 = Math.hypot(tx - mx, ty - my) || 1, ux = (tx - mx) / L0, uy = (ty - my) / L0;
    const slope = Math.max(-0.8, Math.min(0.3, (tz - mz) / L0));
    let ex = mx, ey = my, ez = mz, len = 0, blocked = false;
    for (; len < s.range; len += 3) {
      const x = mx + ux * len, y = my + uy * len, z = mz + slope * len;
      if (z <= 0.5 || this.world.solidAt(x, y, z)) { blocked = true; break; }
      ex = x; ey = y; ez = z;
    }
    const k = A.ramp / s.rampTime;
    A.beam = { x0: mx, y0: my, z0: mz, x1: ex, y1: ey, z1: ez, blocked, k, w: s.width, col: p.pal.beam };
    A.recoil = 0.5 + Math.random() * 0.4; this.cam.shake(0.03 + k * 0.03);
    if (Math.random() < 0.4) this.sfx.laser?.(k);
    if (blocked && Math.random() < 0.6) this.sparks(ex, ey, ez, 2, Math.atan2(-uy, -ux), 140, 100);
    A.tick = (A.tick || 0) - dt; if (A.tick > 0) return;
    A.tick += s.tick;
    const dmg = (s.dmgPerTickMin + (s.dmgPerTickMax - s.dmgPerTickMin) * k) * M.dmg;
    const hits = [];
    for (const e of this.enemies) {
      if (e.dead || e.state === 'drop') continue;
      const tt = Math.max(0, Math.min(len, (e.x - mx) * ux + (e.y - my) * uy)), d = Math.hypot(mx + ux * tt - e.x, my + uy * tt - e.y), bz = mz + slope * tt;
      if (d < e.r + s.width * 0.5 && tt < len + e.r && bz >= e.z - 3 && bz <= e.z + e.def.height + 3) hits.push([tt, e, bz]);
    }
    hits.sort((a, b) => a[0] - b[0]);
    for (const [tt, e, bz] of hits.slice(0, (part.def.behavior.beam?.hitsPerTick ?? s.pierce + 1) + (part.mods.pierce || 0))) {
      this.damageEnemy(e, dmg, ux, uy, 14, { hand, crit: part.mods.critChance || 0, burn: part.mods.burnDps ? [part.mods.burnDps, part.mods.burnTime] : null, noCritFx: true });
      if (Math.random() < 0.5) this.p({ type: 'fire', x: e.x + rand(-4, 4), y: e.y + rand(-4, 4), z: bz + rand(-2, 4), vz: rand(20, 60), size: rand(3, 5), life: rand(0.18, 0.3), g: -30, drag: 3 });
      this.sparks(mx + ux * tt, my + uy * tt, bz, 2, Math.atan2(-uy, -ux), 160, 120);
    }
    for (const c of this.chests) if (c.state === 'idle') { const tt = Math.max(0, Math.min(len, (c.x - mx) * ux + (c.y - my) * uy)); if (Math.hypot(mx + ux * tt - c.x, my + uy * tt - c.y) < c.r + 2) this.damageChest(c, dmg); }
    this.tel('beamTicks'); this.tel('mode_beam');
  },

  // ---------------- spinup · 加特林：转速 6→20 发/s，热量 ----------------
  updateSpin(p, hand, part, A, t, dt, M) {
    const s = part.stats;
    const want = t.down && A.over <= 0;
    A.spin = want ? Math.min(1, A.spin + dt / s.spinUp) : Math.max(0, A.spin - dt / s.spinDown);
    A.swing = 0;
    if (!want) return;
    A.firing = true; p.moveMul = Math.min(p.moveMul, s.moveMulWhileFiring ?? 1);
    const hover = part.def.behavior.hoverBonus && !p.grounded && p.thrusting ? 0.7 : 1;
    this.addHeat(A, s, s.heatPerSecAtMax * A.spin * dt * M.heat * hover);
    if (A.cd > 0) return;
    const rate = s.fireRateMin + (s.fireRateMax - s.fireRateMin) * A.spin; A.cd += 1 / rate;
    const [mx, my, mz] = this.armMuzzle(p, hand), [tx, ty] = this.aimWorld, base = Math.atan2(ty - my, tx - mx);
    const spr = (s.spreadDegMin + (s.spreadDegMax - s.spreadDegMin) * A.spin) * D2R * this.spreadMul(p);
    const n = 1 + (part.mods.projectiles || 0);
    for (let i = 0; i < n; i++) this.bullet(p, hand, part, M, mx, my, mz, base + rand(-spr, spr), s.projSpeed, Math.min(part.def.behavior.projectile?.life ?? 0.8, s.range / s.projSpeed), s.dmg, s.knockback, { kind: 'tracer', tracer: true });
    A.recoil = 1 + A.spin; this.muzzleFx(p, hand, base, 2.6, 0.05, 1);
    if (Math.random() < 0.7) this.ejectCasing(p, hand, mx, my, mz, false);
    this.cam.shake(0.03 + A.spin * 0.03); this.sfx.gun(0.7);
    this.tel('shots_' + hand); this.tel('mode_spinup');
  },

  // ---------------- lockon · 微型导弹：按住锁定、松开发射（无锁 = 直射 2 枚） ----------------
  updateLockon(p, hand, part, A, t, dt, M) {
    const s = part.stats, B = part.def.behavior;
    if (t.down) {
      A.holdT += dt; A.lockT += dt; A.firing = A.cd <= 0;
      if (A.cd > 0) return;
      const max = p.z > (s.airborneZ ?? 32) ? s.maxLocksAirborne : s.maxLocks, range = s.lockRange * (1 + (p.st.lockRangeBonus || 0));
      if (A.lockT >= s.lockTime && A.locks.length < max) {
        A.lockT = 0;
        const half = s.lockConeDeg * D2R, cands = [];
        for (const e of this.enemies) {
          if (e.dead || e.state === 'drop') continue;
          const d = Math.hypot(e.x - p.x, e.y - p.y), da = Math.abs(angDiff(p.aim, Math.atan2(e.y - p.y, e.x - p.x)));
          const cnt = A.locks.filter((x) => x === e).length;
          if (d < range && da < half && cnt < 2) cands.push([cnt * 1000 + d, e]);
        }
        cands.sort((a, b) => a[0] - b[0]);
        if (cands.length) { A.locks.push(cands[0][1]); this.sfx.lock?.(A.locks.length); this.tel('locks'); }
      }
      const autoRel = t.touchAuto && (A.locks.length >= max || A.holdT >= 1.0);
      if (A.holdT >= (B.lock?.maxHold ?? 2.5) || autoRel) this.releaseLock(p, hand, part, A, M);
    } else if (A.holdT > 0) this.releaseLock(p, hand, part, A, M);
  },
  releaseLock(p, hand, part, A, M) {
    const s = part.stats, locks = A.locks.filter((e) => !e.dead);
    const [tx, ty] = this.aimWorld, n = locks.length || s.dumbFireCount;
    for (let i = 0; i < n; i++) this.launchMissile(p, hand, { target: locks[i] || null, tx, ty, dmg: s.dmg * M.dmg, splashR: s.splashRadius, splashDmg: s.splashDmg * M.dmg, speedMin: s.missileSpeedMin, speed: s.missileSpeedMax, turn: s.turnRate, apex: s.apexZ, life: part.def.behavior.projectile?.life ?? 2.4, delay: i * 0.06, i, n, burn: part.mods.burnDps ? [part.mods.burnDps, part.mods.burnTime] : null });
    A.recoil = 2.5; A.cd = s.cooldown * (1 + (part.mods.cooldownMul || 0)); A.locks = []; A.holdT = 0; A.lockT = 0;
    this.cam.shake(0.12); this.freeze(0.02); this.sfx.missile?.();
    this.tel('shots_' + hand); this.tel('mode_lockon'); this.tel('missiles', n);
  },
  /** 抛物线追踪导弹（apex 顶点可越高柱；落地/命中/寿命到 → 爆炸溅射） */
  launchMissile(p, hand, o) {
    const [mx, my, mz] = hand === 'pack' ? this.packMuzzle(p) : hand === 'head' ? [p.x, p.y, p.z + 26] : this.armMuzzle(p, hand);
    const spread = o.n > 1 ? (o.i / (o.n - 1) - 0.5) * 1.6 : 0, a = (o.ang ?? p.aim) + spread + rand(-0.15, 0.15);
    this.bullets.push({ x: mx, y: my, z: mz, vx: Math.cos(a) * o.speedMin * 0.6, vy: Math.sin(a) * o.speedMin * 0.6, vz: 0, life: o.life + (o.delay || 0), delay: o.delay || 0,
      dmg: o.dmg, enemy: false, missile: true, arc: true, target: o.target, tx: o.tx, ty: o.ty, speed: o.speed, speedMin: o.speedMin, turn: o.turn, apex: o.apex, z0: mz, trav: 0,
      radius: o.splashR, splashDmg: o.splashDmg, kb: 160, hand, burn: o.burn, col: { main: '#FFB347', core: '#FFFFFF' }, micro: o.micro });
  },

  // ---------------- melee · 高频刃 3 段连斩 + 空中下劈 ----------------
  updateMelee(p, hand, part, A, t, dt, M) {
    const s = part.stats, C = part.def.behavior.combo;
    if (A.stage < 0) {
      A.idleT += dt; if (A.idleT > (s.comboReset ?? 0.5)) A.combo = 0;
      const want = t.pressed || (t.down && A.idleT > 0.02) || t.touchAuto;
      if (want && A.cd <= 0) {
        if (!p.grounded && p.z >= 14 && !p.bladeDive) { // 空中下劈
          p.bladeDive = { hand, dmg: s.dmg3 * (s.airSlashMul || 1.5) * M.dmg, shockR: s.airSlashShockRadius, shockDmg: s.airSlashShockDmg * M.dmg, fromZ: p.z };
          p.vz = s.airSlashVz; p.diving = false; A.swing = -1.4; A.phase = 'dive'; this.sfx.slash?.(2); this.tel('bladeDives'); return;
        }
        A.stage = A.idleT <= (s.comboWindow ?? 0.35) + (C[A.combo]?.recovery || 0) ? A.combo : 0; A.stT = 0; A.phase = 'windup'; A.hit = new Set();
        const st = C[A.stage]; this.sfx.slash?.(A.stage);
        p.vx += Math.cos(p.aim) * st.lunge * 7; p.vy += Math.sin(p.aim) * st.lunge * 7;
      }
      return;
    }
    const st = C[A.stage], sg = hand === 'left_arm' ? -1 : 1; A.stT += dt * M.rate;
    const arc = st.arcDeg * D2R;
    if (A.phase === 'windup') { A.swing = -sg * arc * 0.5 * Math.min(1, A.stT / st.windup); if (A.stT >= st.windup) { A.phase = 'active'; A.stT = 0; this.p({ type: 'slash', x: p.x, y: p.y, z: p.z + p.hoverZ + 14, ang: p.aim, arc, r: st.reach, life: st.active + 0.08, dir: sg, col: p.pal.slash, stage: A.stage }); } }
    else if (A.phase === 'active') {
      const k = Math.min(1, A.stT / st.active); A.swing = -sg * arc * 0.5 + sg * arc * k;
      this.meleeHits(p, hand, part, A, st, M, arc, A.stage);
      if (st.parry) { // 第 2 段：删除弧内敌弹 + 0.1s 无敌
        for (const b of this.bullets) if (b.enemy && b.life > 0 && Math.hypot(b.x - p.x, b.y - p.y) < st.reach + 6 && Math.abs(angDiff(p.aim, Math.atan2(b.y - p.y, b.x - p.x))) < arc / 2) { b.life = 0; this.sparks(b.x, b.y, b.z, 6, null, 180, 100); this.tel('parried'); p.invuln = Math.max(p.invuln, 0.1); }
      }
      if (A.stT >= st.active) { A.phase = 'recovery'; A.stT = 0; }
    } else if (A.phase === 'recovery' && A.stT >= st.recovery) {
      A.combo = (A.stage + 1) % C.length; A.stage = -1; A.phase = ''; A.idleT = 0; if (A.combo === 0) A.cd = 0.12;
    }
  },
  meleeHits(p, hand, part, A, st, M, arc, stage) {
    const s = part.stats, dmg = [s.dmg1, s.dmg2, s.dmg3][stage] * M.dmg;
    for (const e of this.enemies) {
      if (e.dead || e.state === 'drop' || A.hit.has(e)) continue;
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
      if (d > st.reach + e.r || Math.abs(e.z - p.z) > 26) continue;
      if (Math.abs(angDiff(p.aim, Math.atan2(dy, dx))) > arc / 2 + 0.2) continue;
      if (this.world.lineBlocked(p.x, p.y, p.z + 23, e.x, e.y, e.z + 23)) continue; // 矮掩体（≤22）不挡，墙/柱/集装箱挡
      A.hit.add(e);
      this.damageEnemy(e, dmg, dx / (d || 1), dy / (d || 1), st.knockback, { hand, crit: part.mods.critChance || 0, burn: part.mods.burnDps ? [part.mods.burnDps, part.mods.burnTime] : null });
      this.freeze(st.hitstop); this.cam.shake(stage === 2 ? 0.3 : 0.12);
      this.sparks(e.x, e.y, e.z + 10, 10, Math.atan2(dy, dx), 240, 120); this.tel('bladeHits'); this.tel('mode_melee');
    }
    for (const c of this.chests) if (c.state === 'idle' && !A.hit.has(c) && Math.hypot(c.x - p.x, c.y - p.y) < st.reach + c.r) { A.hit.add(c); this.damageChest(c, dmg); }
  },
  /** 下劈落地：刃伤 ×1.5 + 冲击波 */
  bladeLand(p) {
    const b = p.bladeDive; p.bladeDive = null; const A = p.arms[b.hand]; if (A) { A.phase = ''; A.swing = 0.9; }
    this.landRing(p.x, p.y, p.z + 0.5, b.shockR * 1.3, 0.35, true);
    this.p({ type: 'slash', x: p.x, y: p.y, z: p.z + 6, ang: p.aim, arc: TAU * 0.9, r: b.shockR, life: 0.25, dir: 1, col: p.pal.slash, stage: 3 });
    for (const e of this.enemies) {
      if (e.dead || e.state === 'drop') continue;
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy); if (d > b.shockR + e.r || Math.abs(e.z - p.z) > 30) continue;
      const near = d < 40 + e.r && Math.abs(angDiff(p.aim, Math.atan2(dy, dx))) < 1.4;
      this.damageEnemy(e, b.shockDmg * p.st.shockMul + (near ? b.dmg : 0), dx / (d || 1), dy / (d || 1), 420, { hand: b.hand, slam: true });
    }
    this.cam.shake(0.5); this.freeze(0.07); this.sfx.diveSlam?.(); this.tel('bladeDiveLand');
  },

  // ---------------- guard · 防爆盾：按住举盾（110° 弧，盾值 80，完美格挡反弹 ×2），点按盾击 ----------------
  updateGuard(p, hand, part, A, t, dt, M) {
    const s = part.stats;
    A.bashCd = Math.max(0, A.bashCd - dt); A.guardT += dt;
    if (A.broken > 0) { A.broken -= dt; A.guard = false; if (A.broken <= 0) A.guardHp = A.guardMax * 0.3; }
    else if (A.guardT > s.guardRegenDelay) A.guardHp = Math.min(A.guardMax, A.guardHp + s.guardRegen * dt);
    if (A.bashT > 0) { // 盾击突进
      A.bashT -= dt; A.swing = 0;
      for (const e of this.enemies) {
        if (e.dead || e.state === 'drop' || A.hit.has(e)) continue;
        const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
        if (d < p.r + e.r + 10 && Math.abs(angDiff(p.aim, Math.atan2(dy, dx))) < 1.1 && Math.abs(e.z - p.z) < 20) {
          A.hit.add(e); this.damageEnemy(e, s.bashDmg * M.dmg, dx / d, dy / d, s.bashKnockback, { hand }); e.stun = Math.max(e.stun || 0, s.bashStun);
          this.freeze(part.def.behavior.feel?.bashHitstop ?? 0.06); this.cam.shake(0.25); this.sparks(e.x, e.y, e.z + 10, 12, Math.atan2(dy, dx), 240, 120); this.tel('bashHits');
        }
      }
    }
    if (t.down) {
      A.pressT += dt;
      if (A.pressT >= 0.2 && A.broken <= 0) { if (!A.guard) { A.guard = true; A.raiseAt = this.time; this.sfx.shieldUp?.(); this.tel('guards'); } }
    } else {
      if (A.pressT > 0 && A.pressT < 0.2 && A.bashCd <= 0 && !A.guard) { // 盾击
        A.bashT = s.bashTime; A.bashCd = s.bashCooldown; A.hit = new Set(); A.recoil = -4;
        p.vx += Math.cos(p.aim) * s.bashLunge / s.bashTime; p.vy += Math.sin(p.aim) * s.bashLunge / s.bashTime;
        this.sfx.bash?.(); this.tel('bashes'); this.tel('mode_guard');
      }
      A.pressT = 0; A.guard = false;
    }
    if (A.guard) { p.moveMul = Math.min(p.moveMul, s.moveMulWhileGuard ?? 0.7); A.swing = (hand === 'left_arm' ? 1 : -1) * 0.5; }
  },
  /** 举盾格挡：来袭方向在盾弧内 → 盾值吸收；返回 { blocked, perfect, hand } */
  guardBlock(p, fromAng, dmg) {
    let arc = 0, best = null;
    for (const hand of HANDS) { const A = p.arms[hand], part = p.equip[hand]; if (part?.fireMode === 'guard' && A?.guard) { arc += part.stats.guardArcDeg; best = best || hand; } }
    if (!best) return null;
    if (Math.abs(angDiff(p.aim, fromAng)) > Math.min(220, arc) * D2R / 2) return null;
    const A = p.arms[best], s = p.equip[best].stats, perfect = this.time - A.raiseAt < s.perfectWindow;
    A.guardHp -= dmg; A.guardT = 0; A.pulse = 0.15;
    this.freeze(0.02); this.sfx.shieldHit?.(); this.tel(perfect ? 'perfectBlocks' : 'blocks');
    if (A.guardHp <= 0) { A.guardHp = 0; A.broken = s.brokenLock; A.guard = false; this.sfx.shieldBreak?.(); this.p({ type: 'text', text: 'GUARD BREAK', x: p.x, y: p.y, z: p.z + 40, vz: 24, life: 0.8, col: '255,120,90' }); }
    return { blocked: true, perfect, hand: best, reflect: s.reflectMul };
  },
};
