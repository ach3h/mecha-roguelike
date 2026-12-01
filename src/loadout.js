// v0.2 · 6 部件模块化机甲：装备 → MechStats（docs/parts_catalog.json 字段）、实时拼装数据、头部主动技能、背包多态、身体被动、伤害结算
// 以 mixin 方式挂到 Game.prototype；武器运行时见 weapons.js
import { WORLD } from './config.js';
import { assets, partArt, partVariant, partPlacement, armMuzzleLocal, packPointsLocal } from './assets.js';
import { SLOTS, HANDS, catalog, defaultLoadout, tierOf } from './parts.js';
import { newArmState } from './weapons.js';

const TAU = Math.PI * 2, D2R = Math.PI / 180;
const rand = (a, b) => a + Math.random() * (b - a);
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const X_PAL = { bullet: { main: '#9BFF3A', core: '#E8FFD0' }, jet_flame: ['#F4FFD8', '#9BFF3A', '#3E8F1A'], muzzle_flash: ['#FFFFFF', '#C6FF7A', '#5FA022'], landing_ring: ['#F4FFD8', '#9BFF3A', '#3E8F1A'] };
const ROW = { A: 0, B: 1, C: 2, N: 1 };
const BEAM = { A: '#FFB347', B: '#5FE8FF', C: '#FF2BD6', N: '#9BFF3A' };
/** 零件 archetype（A/B/C/N）→ vfx_palette 配色 */
export const stylePalette = (arch) => (arch === 'N' || arch === 'X' ? null : assets.vfx.palette?.player?.[arch]) || (arch === 'N' ? X_PAL : assets.vfx.palette?.player?.B) || X_PAL;
const sumMods = (parts) => { const m = {}; for (const p of parts) if (p) for (const [k, v] of Object.entries(p.mods || {})) m[k] = (m[k] || 0) + v; return m; };

export const LoadoutMixin = {
  /** 一键换整套 A/B/C（catalog.defaultLoadouts），保留 HP 比例 */
  applyPreset(id, silent = false) {
    if (!catalog.loadouts[id]) id = catalog.data.defaultLoadouts[0].id;
    this.presetKey = id; this.player.equip = defaultLoadout(id);
    this.applyLoadout(silent ? 'init' : 'preset');
    if (!silent) {
      const p = this.player;
      this.landRing(p.x, p.y, p.z + 0.5, 42, 0.45, true);
      for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; this.p({ type: 'spark', x: p.x + Math.cos(a) * 10, y: p.y + Math.sin(a) * 10, z: p.z + rand(2, 24), vx: Math.cos(a) * 60, vy: Math.sin(a) * 60, vz: rand(40, 120), life: 0.4, g: 200 }); }
      this.p({ type: 'text', text: catalog.loadouts[id].name || id, x: p.x, y: p.y, z: p.z + 44, vz: 26, life: 1.1, col: '62,242,255' });
      for (const s of SLOTS) p.partFlash[s] = 0.25;
      this.sfx.equip?.();
      try { localStorage.setItem('mecha.loadout', id); } catch (e) { /* ignore */ }
    }
  },
  cyclePreset() { const ids = catalog.data.defaultLoadouts.map((l) => l.id); this.applyPreset(ids[(ids.indexOf(this.presetKey) + 1) % ids.length]); },

  /** 6 部件 → MechStats（每次换装调用；规则见 v02_parts_loot_spec §1.2） */
  applyLoadout(reason = '') {
    const p = this.player, E = p.equip;
    const Ls = E.legs.stats, T = E.torso.stats, K = E.backpack.stats, H = E.head.stats;
    const G = sumMods([E.legs, E.torso, E.head, E.backpack]);
    const prev = p.st, oldTorso = p.torsoUid;
    const hpRatio = p.maxHp ? p.hp / p.maxHp : 1, enRatio = p.energyMax ? p.energy / p.energyMax : 1;
    const TB = E.torso.def.behavior, LB = E.legs.def.behavior, KB = E.backpack.def.behavior, HB = E.head.def.behavior;
    p.st = {
      speed: Ls.speed * (T.moveMul ?? 1) * (1 + (G.speedMul || 0)), accel: Ls.accel, friction: Ls.friction, turn: Ls.turnRate, stability: Ls.stability,
      jumpVz: Ls.jumpVz, airControl: Ls.airControl, slamMinVz: Ls.slamMinVz, shockMul: Ls.landingShockMul * (1 + (G.landingShockMul || 0)), hoverZ: Ls.hoverZ || 0,
      collH: Ls.collisionHeight || 24, kbTakenMul: LB.knockbackTakenMul || 1, legSpecial: LB.special?.id || null, legsB: LB, legType: LB.type,
      hpMax: Math.round(T.hpMax + (G.hpMax || 0)), armor: Math.min(0.5, T.armorPct || 0), shieldMax: T.shieldMax || 0, shieldRegen: (T.shieldRegen || 0) * (1 + (G.shieldRegenMul || 0)),
      shieldDelay: T.shieldDelay || 3, graze: T.grazeChance || 0, passive: TB.passive?.id || null, passiveDef: TB.passive || null,
      packType: KB.type, packId: E.backpack.id, pk: K, energyMax: K.energyMax + (G.energyMax || 0), energyRegen: K.energyRegen * (1 + (G.energyRegenMul || 0)), jumpCost: K.jumpCost ?? 22,
      packCdMul: Math.max(0.5, 1 + (E.backpack.mods.cooldownMul || 0)),
      skill: HB.active?.id || null, skillName: HB.active?.name || '', sk: H, skillCdMul: Math.max(0.5, 1 + (E.head.mods.cooldownMul || 0)), skillDurMul: 1 + (G.skillDurationMul || 0),
      critChance: 0.1 + (H.critChance || 0) + (E.head.mods.critChance || 0), aimAssist: 25 + (H.aimAssistDeg || 0), lockRangeBonus: H.lockRangeBonus || 0,
      extraInvuln: H.extraInvuln || 0, healOnKill: G.healOnKill || 0, telegraphLead: H.telegraphLead || 0, packDmgMul: 1 + (E.backpack.mods.dmgMul || 0),
    };
    const S = p.st;
    p.maxHp = S.hpMax; p.maxShield = S.shieldMax; p.energyMax = S.energyMax;
    p.hp = reason === 'init' ? p.maxHp : Math.max(1, Math.ceil(p.maxHp * hpRatio));
    p.torsoUid = E.torso.uid;
    if (reason === 'init' || reason === 'preset') p.shield = p.maxShield;
    else if (oldTorso !== E.torso.uid) p.shield = 0;      // 换身体：护盾清空，重新走 shieldDelay
    p.shield = Math.min(p.shield || 0, p.maxShield);
    p.energy = reason === 'init' ? p.energyMax : p.energyMax * enRatio;
    p.skillMax = H.cooldown * S.skillCdMul;
    if (reason === 'init' || reason === 'preset' || prev?.skill !== S.skill) p.skillCd = 0;
    p.skillCd = Math.min(p.skillCd || 0, p.skillMax);
    if (reason === 'init' || prev?.packId !== S.packId) { p.packCd = 0; p.autoT = K.autoInterval ? 1.2 : 0; p.salvoQ = []; p.drones = this.makeDrones(p); }
    // 左右手：换上的武器立即可用；未变化的手保留状态
    for (const h of HANDS) {
      const part = E[h];
      if (!p.arms[h] || p.arms[h].uid !== part?.uid) { p.arms[h] = newArmState(part, h, E[h === 'left_arm' ? 'right_arm' : 'left_arm']); p.arms[h].uid = part?.uid; }
    }
    // 外观：6 个部件的真实 PNG（manifest.parts[catalogId]）按 parts_standard compose 挂点实时拼装；左手 = 右手切片 y→23−y 镜像
    //       品质 ≥ 精良时用 emissive_mask 把发光材质染成品质色
    const torsoSt = partArt(E.torso.id);
    p.parts = {};
    for (const s of SLOTS) {
      const part = E[s]; if (!part) { p.parts[s] = null; continue; }
      const base = partArt(part.id); if (!base) { p.parts[s] = null; continue; }
      const st = partVariant(base, part.rarity, tierOf(part).color);
      p.parts[s] = { st, part, ...partPlacement(s, base, torsoSt) };
      if (s === 'left_arm' || s === 'right_arm') p.parts[s].muzzle = armMuzzleLocal(s, base, torsoSt);
      if (s === 'backpack') p.parts[s].nozzles = packPointsLocal(base, torsoSt);
    }
    p.droneSt = assets.stacks['drone:' + E.backpack.id] || null;
    p.upperZ = (partArt(E.legs.id)?.def?.mountZ) ?? (Ls.mountLayer ? Ls.mountLayer * 0.5 : 11);
    p.hoverZ = S.hoverZ; p.hipZ = p.upperZ; p.height = S.collH;
    p.pal = { ...stylePalette(E.torso.archetype), beam: BEAM[E.right_arm?.archetype] || BEAM.B, slash: BEAM[E.left_arm?.archetype] || BEAM.C };
    p.row = ROW[E.torso.archetype] ?? 1;
    this.loadoutVersion = (this.loadoutVersion || 0) + 1;
  },

  // ---------------- 头部主动技能（E） ----------------
  skillReady() { const p = this.player; return !p.dead && p.skillCd <= 0 && !p.empT && !p.paint; },
  /** E 按下：多数技能立即释放；salvo_paint = 按住锁定、松开发射 */
  skillPress() {
    const p = this.player, S = p.st, H = S.sk;
    if (!this.skillReady()) { if (!p.dead && p.skillCd > 0) this.hint(`技能冷却 ${p.skillCd.toFixed(1)}s`); return false; }
    const dur = S.skillDurMul;
    this.tel('skillUses'); this.lastSkill = S.skill;
    switch (S.skill) {
      case 'weakpoint_scan': {
        this.p({ type: 'scan', x: p.x, y: p.y, z: p.z + 14, ang: p.aim, cone: H.coneDeg * D2R, r: H.range, life: 0.55 });
        let n = 0;
        for (const e of this.enemies) {
          if (e.dead || e.state === 'drop') continue;
          const d = Math.hypot(e.x - p.x, e.y - p.y);
          if (d < H.range && Math.abs(angDiff(p.aim, Math.atan2(e.y - p.y, e.x - p.x))) < H.coneDeg * D2R / 2) { e.marked = H.duration * dur; e.markCrit = H.markCritBonus; e.markMul = H.markCritMul; n++; }
        }
        this.lastSkillHits = n; this.sfx.scan?.(); break;
      }
      case 'emp_burst': p.empT = H.windup; this.sfx.charge(); this.p({ type: 'ring', x: p.x, y: p.y, z: p.z + 1, r0: H.radius, r1: 10, life: H.windup, col: '140,200,255' }); break;
      case 'holo_decoy': {
        this.decoy = { x: p.x, y: p.y, z: p.z, r: p.r, hp: H.decoyHp, maxHp: H.decoyHp, t: H.decoyTime * dur, T: H.decoyTime * dur, aim: p.aim, legAngle: p.legAngle, explodeR: H.decoyExplodeRadius, explodeDmg: H.decoyExplodeDmg, taunt: H.tauntRadius };
        p.stealth = H.stealthTime * dur; this.sfx.decoy?.();
        for (let i = 0; i < 14; i++) this.p({ type: 'spark', x: p.x + rand(-8, 8), y: p.y + rand(-8, 8), z: p.z + rand(2, 26), vx: rand(-40, 40), vy: rand(-40, 40), vz: rand(20, 80), life: 0.4, g: 0, col: 'holo' });
        break;
      }
      case 'salvo_paint': p.paint = { t: 0, lockT: 0, locks: [] }; this.sfx.lock?.(0); return true; // 冷却在发射时开始
      case 'time_dilation': this.chronoT = H.duration * dur; this.chronoMax = this.chronoT; this.sfx.chrono?.(); this.p({ type: 'ring', x: p.x, y: p.y, z: p.z + 1, r0: 8, r1: 220, life: 0.6, col: '62,242,255' }); break;
      default: return false;
    }
    p.skillCd = p.skillMax; p.skillFlash = 0.3;
    return true;
  },
  skillRelease() { const p = this.player; if (p.paint) this.firePaint(p); },
  updateSkill(p, dt, held) {
    const H = p.st.sk, fast = p.overloadT > 0 ? 2 : 1;
    if (!p.paint && !p.empT) p.skillCd = Math.max(0, p.skillCd - dt * fast);
    p.skillFlash = Math.max(0, (p.skillFlash || 0) - dt);
    if (p.empT > 0) { p.empT -= dt; if (p.empT <= 0) { p.empT = 0; this.empBlast(p, H); } }
    if (p.paint) {
      const P = p.paint; P.t += dt; P.lockT += dt;
      if (P.lockT >= H.lockTime && P.locks.length < H.maxLocks) {
        P.lockT = 0; const live = this.enemies.filter((e) => !e.dead && e.state !== 'drop' && Math.hypot(e.x - p.x, e.y - p.y) < H.range && Math.abs(angDiff(p.aim, Math.atan2(e.y - p.y, e.x - p.x))) < H.coneDeg * D2R / 2)
          .sort((a, b) => P.locks.filter((x) => x === a).length - P.locks.filter((x) => x === b).length || Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
        if (live.length) { P.locks.push(live[0]); this.sfx.lock?.(P.locks.length); }
      }
      if (!held || P.t >= H.maxHold || P.locks.length >= H.maxLocks) this.firePaint(p);
    }
    if (p.stealth > 0) p.stealth -= dt;
    if (this.chronoT > 0) this.chronoT -= dt;
    const D = this.decoy;
    if (D) { D.t -= dt; if (D.t <= 0 || D.hp <= 0) this.decoyExplode(D); }
  },
  firePaint(p) {
    const P = p.paint, H = p.st.sk; p.paint = null;
    const locks = P.locks.length ? P.locks : [];
    for (let i = 0; i < Math.max(1, locks.length); i++) this.launchMissile(p, 'head', { target: locks[i] || null, tx: this.aimWorld[0], ty: this.aimWorld[1], dmg: H.missileDmg, splashR: H.splashRadius, splashDmg: H.splashDmg, speedMin: 220, speed: 440, turn: 5.5, apex: H.apexZ, life: 2.8, delay: i * 0.05, i, n: Math.max(1, locks.length), ang: p.aim + Math.PI * (i % 2 ? 0.5 : -0.5) });
    p.skillCd = p.skillMax; p.skillFlash = 0.3; this.sfx.missile?.(); this.tel('paintMissiles', locks.length);
    this.lastSkillHits = locks.length;
  },
  empBlast(p, H) {
    this.p({ type: 'ring', x: p.x, y: p.y, z: p.z + 1, r0: 8, r1: H.radius, life: 0.4, col: '140,200,255' });
    this.p({ type: 'ring', x: p.x, y: p.y, z: p.z + 14, r0: 4, r1: H.radius * 0.8, life: 0.3, col: '230,245,255' });
    for (let i = 0; i < 30; i++) { const a = rand(0, TAU), r = rand(10, H.radius); this.p({ type: 'spark', x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r, z: p.z + rand(2, 20), vx: 0, vy: 0, vz: rand(20, 80), life: rand(0.2, 0.4), g: 0, col: 'emp' }); }
    let n = 0;
    for (const e of this.enemies) {
      if (e.dead || e.state === 'drop') continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < H.radius + e.r) { e.stun = e.def.elite ? H.stunElite : H.stun; this.damageEnemy(e, H.dmg, (e.x - p.x) / (d || 1), (e.y - p.y) / (d || 1), 120, { slam: true }); n++; }
    }
    let cleared = 0;
    for (const b of this.bullets) if (b.enemy && Math.hypot(b.x - p.x, b.y - p.y) < H.radius) { b.life = 0; cleared++; }
    this.lastSkillHits = n; this.empCleared = cleared;
    this.cam.shake(0.35); this.freeze(0.05); this.sfx.emp?.(); this.hud?.slamFlash?.();
  },
  decoyExplode(D) {
    this.decoy = null;
    this.explosion(D.x, D.y, D.z, false);
    for (const e of this.enemies) { if (e.dead || e.state === 'drop') continue; const d = Math.hypot(e.x - D.x, e.y - D.y); if (d < D.explodeR + e.r) this.damageEnemy(e, D.explodeDmg, (e.x - D.x) / (d || 1), (e.y - D.y) / (d || 1), 300, { slam: true }); }
    this.sfx.explode(false); this.tel('decoyBooms');
  },

  // ---------------- 背包（Shift） ----------------
  makeDrones(p) { const K = p.st?.pk; return K?.drones ? Array.from({ length: K.drones }, (_, i) => ({ i, a: (i / K.drones) * TAU, x: p.x, y: p.y, z: p.z + 16, cd: 0.1 * i, icd: 0, beam: null })) : []; },
  packMuzzle(p) { const B = p.parts.backpack, c = Math.cos(p.aim), s = Math.sin(p.aim), m = B ? [B.nozzles[0][0] + 2, 0, (B.L0 + B.st.count) * 0.5] : [-6, 0, 10]; return [p.x + c * m[0] - s * m[1], p.y + s * m[0] + c * m[1], p.z + p.hoverZ + p.upperZ + m[2]]; },
  packPress() {
    const p = this.player, S = p.st, K = S.pk; if (p.dead) return false;
    if (p.packCd > 0) { this.hint(`背包冷却 ${p.packCd.toFixed(1)}s`); return false; }
    switch (S.packType) {
      case 'jet': // 爆发升空
        if (p.energy < K.boostCost) return this.hint('能量不足'), false;
        p.energy -= K.boostCost; p.vz = Math.max(p.vz, K.boostVz); p.grounded = false; p.jetLift = true; p.packCd = K.boostCooldown * S.packCdMul;
        this.landRing(p.x, p.y, p.z + 0.5, 34, 0.3); this.sfx.jet(); this.cam.shake(0.2); this.tel('pack_jet'); return true;
      case 'dash': {
        if (p.energy < K.dashCost) return this.hint('能量不足'), false;
        if (!p.grounded && p.airDashes <= 0) return false;
        const [mx, my] = this.input.moveVec(); let [wx, wy] = this.cam.screenDirToWorld(mx, my);
        if (Math.hypot(wx, wy) < 0.2) { wx = Math.cos(p.aim); wy = Math.sin(p.aim); }
        const l = Math.hypot(wx, wy); p.dashDir = [wx / l, wy / l]; p.dashT = K.dashTime; p.energy -= K.dashCost; p.packCd = K.dashCooldown * S.packCdMul;
        p.invuln = Math.max(p.invuln, K.dashIframes); p.iframeDash = K.dashIframes; if (!p.grounded) p.airDashes--;
        p.vx = p.dashDir[0] * K.dashSpeed; p.vy = p.dashDir[1] * K.dashSpeed; if (!p.grounded) p.vz = Math.max(p.vz, 0);
        this.sfx.dash?.(); this.cam.kick(0, 0, 0); this.tel('pack_dash'); return true;
      }
      case 'auto_weapon':
        if (K.salvoCount) { // 导弹巢：手动齐射，前方 160° 敌人平均分配
          const live = this.enemies.filter((e) => !e.dead && e.state !== 'drop' && Math.abs(angDiff(p.aim, Math.atan2(e.y - p.y, e.x - p.x))) < K.salvoConeDeg * D2R / 2);
          for (let i = 0; i < K.salvoCount; i++) p.salvoQ.push({ t: i * 0.04, target: live.length ? live[i % live.length] : null });
          p.packCd = K.salvoCooldown * S.packCdMul; this.sfx.missile?.(); this.tel('pack_salvo'); return true;
        }
        if (K.drones) { // 无人机集火
          const [tx, ty] = this.aimWorld; let best = null, bd = 1e9;
          for (const e of this.enemies) { if (e.dead || e.state === 'drop') continue; const d = Math.hypot(e.x - tx, e.y - ty); if (d < bd) { bd = d; best = e; } }
          if (!best) return this.hint('无目标'), false;
          p.focus = { target: best, t: K.focusTime }; p.packCd = K.focusCooldown * S.packCdMul; this.sfx.lock?.(4); this.tel('pack_focus'); return true;
        }
    }
    return false;
  },
  updatePack(p, dt) {
    const S = p.st, K = S.pk, fast = p.overloadT > 0 ? 2 : 1;
    p.packCd = Math.max(0, (p.packCd || 0) - dt * fast);
    if (p.grounded) p.airDashes = K.airDashes || 0;
    if (p.dashT > 0) {
      p.dashT -= dt;
      if (Math.random() < 0.9) this.p({ type: 'ghost', x: p.x, y: p.y, z: p.z, aim: p.aim, legAngle: p.legAngle, life: 0.22, col: p.pal.bullet?.main || '#5FD4FF' });
      for (let i = 0; i < 2; i++) this.p({ type: 'flame', cols: p.pal.jet_flame, x: p.x - p.dashDir[0] * 8 + rand(-3, 3), y: p.y - p.dashDir[1] * 8 + rand(-3, 3), z: p.z + 14, vx: -p.dashDir[0] * 160, vy: -p.dashDir[1] * 160, vz: rand(-20, 20), size: rand(3, 6), life: rand(0.1, 0.2) });
      if (p.dashT <= 0) { const sp = Math.hypot(p.vx, p.vy) || 1, keep = Math.min(1, S.speed * 1.1 / sp); p.vx *= keep; p.vy *= keep; }
    }
    if (K.autoInterval) { // 导弹巢自动发射：380u 内最近敌人，无需视线
      p.autoT -= dt;
      if (p.autoT <= 0) {
        const tgt = this.nearestEnemy(p.x, p.y, K.autoRange);
        if (tgt) { for (let i = 0; i < K.autoCount; i++) p.salvoQ.push({ t: i * 0.12, target: tgt }); p.autoT = K.autoInterval; this.tel('pack_auto'); } else p.autoT = 0.3;
      }
    }
    if (p.salvoQ?.length) {
      for (const q of p.salvoQ) q.t -= dt;
      while (p.salvoQ.length && p.salvoQ[0].t <= 0) {
        const q = p.salvoQ.shift();
        this.launchMissile(p, 'pack', { target: q.target && !q.target.dead ? q.target : null, tx: this.aimWorld[0], ty: this.aimWorld[1], dmg: K.missileDmg * S.packDmgMul, splashR: K.splashRadius, splashDmg: K.splashDmg * S.packDmgMul, speedMin: 160, speed: 380, turn: 5, apex: K.apexZ, life: 2.6, i: 0, n: 1, ang: p.aim + Math.PI + rand(-1.2, 1.2), micro: true });
        this.p({ type: 'smoke', ...Object.fromEntries(['x', 'y', 'z'].map((k, i) => [k, this.packMuzzle(p)[i]])), vz: 40, size: 5, life: 0.4, drag: 3, col: '220,200,190', alpha: 0.4 });
        this.tel('packMissiles');
      }
    }
    if (K.drones) this.updateDrones(p, dt, K);
    if (p.focus) { p.focus.t -= dt; if (p.focus.t <= 0 || p.focus.target.dead) p.focus = null; }
  },
  nearestEnemy(x, y, range, los = null) {
    let best = null, bd = range;
    for (const e of this.enemies) { if (e.dead || e.state === 'drop') continue; const d = Math.hypot(e.x - x, e.y - y); if (d < bd && (!los || !this.world.lineBlocked(los[0], los[1], los[2], e.x, e.y, e.z + e.def.height * 0.5))) { bd = d; best = e; } }
    return best;
  },
  updateDrones(p, dt, K) {
    const F = p.focus;
    for (const d of p.drones) {
      d.a += dt * 2.4; d.cd -= dt; d.icd -= dt; d.beam = Math.max(0, (d.beam || 0) - dt) || 0;
      let hx, hy, hz;
      if (F) { const e = F.target; hx = e.x + Math.cos(d.a * 2) * (e.r + 10); hy = e.y + Math.sin(d.a * 2) * (e.r + 10); hz = e.z + e.def.height + 6; }
      else { hx = p.x + Math.cos(d.a + d.i * Math.PI) * K.orbitRadius; hy = p.y + Math.sin(d.a + d.i * Math.PI) * K.orbitRadius; hz = p.z + p.hoverZ + K.orbitZ + Math.sin(d.a * 1.7 + d.i) * 2; }
      const k = 1 - Math.exp(-dt * (F ? 6 : 10)); d.x += (hx - d.x) * k; d.y += (hy - d.y) * k; d.z += (hz - d.z) * k;
      if (d.cd <= 0) {
        const tgt = F ? F.target : this.nearestEnemy(d.x, d.y, K.laserRange, [d.x, d.y, d.z]);
        if (tgt) {
          d.cd = K.laserTick; d.tx = tgt.x; d.ty = tgt.y; d.tz = tgt.z + tgt.def.height * 0.5; d.beam = 0.07;
          this.damageEnemy(tgt, K.laserDmg * (F ? K.focusDmgMul : 1) * p.st.packDmgMul, (tgt.x - d.x) / 100, (tgt.y - d.y) / 100, 8, { noCritFx: true });
          this.sparks(d.tx, d.ty, d.tz, 2, null, 100, 60); this.tel('droneShots'); if (Math.random() < 0.4) this.sfx.drone?.();
        } else d.cd = 0.1;
      }
      if (!F && d.icd <= 0) { // 防空拦截
        for (const b of this.bullets) if (b.enemy && b.life > 0 && Math.hypot(b.x - d.x, b.y - d.y) < K.interceptRadius) {
          b.life = 0; d.icd = K.interceptCooldown; d.tx = b.x; d.ty = b.y; d.tz = b.z; d.beam = 0.08; this.sparks(b.x, b.y, b.z, 5, null, 140, 80); this.tel('intercepts'); break;
        }
      }
    }
  },

  // ---------------- 身体被动 / 腿部特性 / 护盾 ----------------
  updateDefense(p, dt) {
    const S = p.st, since = this.time - (p.lastHurt ?? -99);
    if (p.maxShield > 0 && since > S.shieldDelay && p.shield < p.maxShield) p.shield = Math.min(p.maxShield, p.shield + S.shieldRegen * dt);
    p.redline = S.passive === 'redline' && p.hp < p.maxHp * 0.3;
    if (p.overloadT > 0) { p.overloadT -= dt; if (Math.random() < 0.4) this.p({ type: 'flame', cols: ['#FFF4CF', '#FFA733', '#FF5A1F'], x: p.x + rand(-8, 8), y: p.y + rand(-8, 8), z: p.z + rand(6, 22), vx: 0, vy: 0, vz: rand(40, 90), size: rand(2, 4), life: rand(0.2, 0.35) }); }
    p.passiveCd = Math.max(0, (p.passiveCd || 0) - dt);
    // 重装腿：静止 0.4s 进入锚定（散布 ×0.6、受伤 ×0.85、免击退）
    if (S.legSpecial === 'anchor_brace') {
      const still = p.grounded && Math.hypot(p.vx, p.vy) < 12; p.braceT = still ? (p.braceT || 0) + dt : 0;
      const was = p.brace; p.brace = p.braceT >= (S.legsB.special.brace?.delay ?? 0.4);
      if (p.brace && !was) { this.p({ type: 'ring', x: p.x, y: p.y, z: p.z + 0.5, r0: 18, r1: 12, life: 0.2, col: '255,200,90' }); this.sfx.clank(); }
    } else p.brace = false;
    for (const s of SLOTS) if (p.partFlash[s] > 0) p.partFlash[s] -= dt;
  },
  /** 造成伤害 → 熔炉过载充能 */
  onDamageDealt(dmg) {
    const p = this.player, S = p.st;
    if (S.passive === 'furnace' && !(p.overloadT > 0)) {
      p.overload = Math.min(S.pk && p.equip.torso.stats.overloadMax || 100, (p.overload || 0) + dmg * p.equip.torso.stats.overloadPerDmg);
      if (p.overload >= (p.equip.torso.stats.overloadMax || 100)) { p.overload = 0; p.overloadT = p.equip.torso.stats.overloadTime || 5; this.sfx.wave?.(); this.p({ type: 'text', text: 'OVERLOAD', x: p.x, y: p.y, z: p.z + 42, vz: 24, life: 1, col: '255,170,60' }); this.tel('overloads'); }
    }
  },
  passiveBurst(p, R, dmg, kb, col = '255,200,90') {
    this.p({ type: 'ring', x: p.x, y: p.y, z: p.z + 0.5, r0: 6, r1: R, life: 0.35, col });
    for (const e of this.enemies) { const d = Math.hypot(e.x - p.x, e.y - p.y); if (!e.dead && e.state !== 'drop' && d < R + e.r) this.damageEnemy(e, dmg, (e.x - p.x) / (d || 1), (e.y - p.y) / (d || 1), kb, { slam: true }); }
  },
  /** 玩家受击结算（spec §1.2）：举盾 → 擦弹 → 护盾（不吃减伤）→ 溢出 ×(1−armorPct) → HP */
  hurtPlayer(dmg, dx, dy, kb, kind = 'bullet', bullet = null) {
    const p = this.player, S = p.st;
    if (p.dead || p.invuln > 0) return 'immune';
    const fromAng = Math.atan2(-dy, -dx);
    const g = this.guardBlock(p, fromAng, dmg);
    if (g) {
      if (bullet && g.perfect) { // 完美格挡：反弹 ×2
        const sp = Math.hypot(bullet.vx, bullet.vy);
        this.bullets.push({ ...bullet, enemy: false, vx: -bullet.vx, vy: -bullet.vy, vz: 0, dmg: bullet.dmg * 10 * g.reflect, life: 1.2, col: { main: '#FFE27A', core: '#FFFFFF' }, kind: 'reflect', hand: g.hand, x: p.x + Math.cos(fromAng) * 14, y: p.y + Math.sin(fromAng) * 14 });
        this.sparks(p.x + Math.cos(fromAng) * 12, p.y + Math.sin(fromAng) * 12, p.z + 12, 10, fromAng, 220, 100); void sp;
      } else this.sparks(p.x + Math.cos(fromAng) * 12, p.y + Math.sin(fromAng) * 12, p.z + 12, 6, fromAng, 160, 80);
      p.vx += dx * kb * 0.25; p.vy += dy * kb * 0.25;
      return 'blocked';
    }
    if (kind === 'bullet' && S.graze > 0 && Math.random() < S.graze) { this.p({ type: 'text', text: 'GRAZE', x: p.x, y: p.y, z: p.z + 34, vz: 30, life: 0.5, col: '255,43,214' }); this.tel('grazes'); return 'graze'; }
    p.lastHurt = this.time;
    let hpDmg = dmg;
    if (p.shield > 0) {
      const a = Math.min(p.shield, hpDmg); p.shield -= a; hpDmg -= a;
      this.p({ type: 'shieldhit', x: p.x, y: p.y, z: p.z + p.height * 0.5, life: 0.18, R: p.r + 5 });
      if (p.shield <= 0.01) {
        p.shield = 0; this.sfx.shieldBreak?.(); this.sparks(p.x, p.y, p.z + 12, 16, null, 200, 160);
        this.p({ type: 'text', text: 'SHIELD BREAK', x: p.x, y: p.y, z: p.z + 40, vz: 24, life: 0.8, col: '120,200,255' });
        if (S.passive === 'shield_burst' && p.passiveCd <= 0) { // 破盾脉冲
          const E = S.passiveDef.effect; p.passiveCd = S.passiveDef.cooldown; p.invuln = Math.max(p.invuln, E.invuln);
          this.passiveBurst(p, E.radius, E.dmg, E.knockback, '120,200,255');
          if (E.clearBullets) for (const b of this.bullets) if (b.enemy && Math.hypot(b.x - p.x, b.y - p.y) < E.radius) b.life = 0;
          this.tel('shieldBursts');
        }
      }
    }
    hpDmg *= 1 - S.armor; if (p.brace) hpDmg *= S.legsB.special.brace?.dmgTakenMul ?? 0.85;
    if (S.passive === 'recoil_plate' && kind !== 'bullet' && p.passiveCd <= 0) { const E = S.passiveDef.effect; p.passiveCd = S.passiveDef.cooldown; this.passiveBurst(p, E.radius, E.dmg, E.knockback); this.tel('recoilPlates'); }
    p.invuln = Math.max(p.invuln, 0.35 + S.extraInvuln);
    kb = p.brace ? 0 : kb / Math.max(0.5, S.stability) * S.kbTakenMul;
    p.vx += dx * kb; p.vy += dy * kb;
    if (hpDmg <= 0) { this.kickWorld(dx, dy, 0.6); this.cam.shake(0.12); this.sfx.shieldHit?.(); this.hud?.hurt(true); return 'shield'; }
    p.hp -= hpDmg; p.flash = 0.052;
    this.freeze(0.04); this.kickWorld(dx, dy, 1.3); this.cam.shake(0.3);
    this.sfx.hurt(); this.hud?.hurt();
    this.sparks(p.x, p.y, p.z + 12, 8, Math.atan2(dy, dx), 180, 100);
    if (p.hp <= 0) { p.hp = 0; p.dead = true; this.explosion(p.x, p.y, p.z, true); this.sfx.explode(true); this.cam.shake(0.9); }
    return 'hp';
  },
  hint(text) { const p = this.player; if ((this.time - (this.hintT || -9)) < 0.6) return; this.hintT = this.time; this.p({ type: 'text', text, x: p.x, y: p.y, z: p.z + 36, vz: 20, life: 0.7, col: '160,200,220' }); },
};
