// 核心战斗循环：玩家机甲、喷射跳跃、子弹 z 高度、敌人 AI、波次、打击感
import { PLAYER, ENEMIES, WORLD, FEEL, WAVES } from './config.js';
import { assets, skinKey, vfxRow, playerPalette, hexRgb } from './assets.js';
const ROWS = { A: 0, B: 1, C: 2, enemy: 3 };
import { World, Rng } from './world.js';
import { Camera } from './camera.js';
import { LoadoutMixin } from './loadout.js';
import { WeaponMixin, RANGED, AUTO_TOUCH } from './weapons.js';
import { LootMixin } from './loot.js';
import { catalog, HANDS } from './parts.js';

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const angLerp = (a, b, t) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return a + d * t; };

export class Game {
  constructor({ input, sfx, hud, seed = 7, loadout = 'B', debug = false, crateFirst = null }) {
    this.input = input; this.sfx = sfx; this.hud = hud; this.seed = seed;
    this.initialPreset = loadout; this.debug = debug; this.crateFirstAt = crateFirst;
    this.cam = new Camera();
    this.world = new World(seed);
    this.onWorld?.(this.world);
    this.reset(true);
  }
  reset(first = false) {
    if (!first) { this.world = new World(this.seed + Math.floor(Math.random() * 1000)); this.renderer?.setWorld(this.world); }
    const C = WORLD.w / 2;
    this.player = this.makeMech('player', C, C + 20);
    const p0 = this.player; p0.aim = -Math.PI / 2; p0.legAngle = -Math.PI / 2;
    Object.assign(p0, { equip: {}, arms: {}, partFlash: {}, shield: 0, maxShield: 0, energy: 0, energyMax: 100, skillCd: 0, skillMax: 0, dashT: 0, packCd: 0, salvoQ: [], drones: [], lastHurt: -99, hoverZ: 0, overload: 0, overloadT: 0, maxZ: 0 });
    this.enemies = []; this.bullets = []; this.particles = []; this.spawnMarks = [];
    this.wave = 0; this.kills = 0; this.combo = 0; this.comboT = 0; this.bestCombo = 0; this.score = 0;
    this.hitstop = 0; this.time = 0; this.waveBreak = 1.2; this.spawnQueue = []; this.spawnT = 0;
    this.gameOver = false; this.deadT = 0; this.fireCd = 0; this.muzzleSide = 0;
    this.telemetry = {}; this.shotSeq = 0; this.decoy = null; this.chronoT = 0; this.lastSkill = null;
    if (this.linked === undefined) { try { this.linked = localStorage.getItem('mecha.fireMode') === 'linked'; } catch (e) { this.linked = false; } }
    this.resetLoot();
    this.applyPreset(this.presetKey || this.initialPreset || 'B', true);
    this.cam.snap(this.player);
    this.hud?.gameOver(false);
  }
  /** 一键热切换玩家机体（下盘/上身两个 stack 同时换），带“叠层”出场特效 */
  setSkin(id, silent = false) {
    this.skin = id;
    const p = this.player; if (!p) return;
    p.assetLower = skinKey(id, 'player_legs'); p.assetUpper = skinKey(id, 'player_torso');
    if (silent) return;
    const name = assets.manifest?.skins?.[id]?.name || id;
    this.p({ type: 'ring', x: p.x, y: p.y, z: p.z + 0.5, r0: 4, r1: 40, life: 0.45, col: '62,242,255' });
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; this.p({ type: 'spark', x: p.x + Math.cos(a) * 10, y: p.y + Math.sin(a) * 10, z: p.z + rand(2, 24), vx: Math.cos(a) * 60, vy: Math.sin(a) * 60, vz: rand(40, 120), life: 0.4, g: 200 }); }
    this.p({ type: 'text', text: name.split(' ').slice(0, 2).join(' '), x: p.x, y: p.y, z: p.z + 40, vz: 26, life: 1.1, col: '62,242,255' });
    p.flash = 0.08; this.sfx.wave?.();
    try { localStorage.setItem('mecha.skin', id); } catch (e) { /* ignore */ }
  }
  get pal() { return this.player?.pal || playerPalette(this.skin); }
  get row() { return this.player?.row ?? ROWS[vfxRow(this.skin)] ?? 1; }
  /** 落地/震荡环：美术环形序列帧（按机体 A/B/C 配色）+ 同色矢量环 */
  landRing(x, y, z, R, life = 0.4, strong = false) {
    const pal = this.pal, cols = pal?.landing_ring || ['#EAFBFF', '#5FD4FF', '#2A5BD0'];
    this.p({ type: 'ringsprite', x, y, z, R, row: this.row, life });
    this.p({ type: 'ring', x, y, z, r0: 6, r1: R, life: life + 0.1, col: hexRgb(cols[1]) });
    if (strong) this.p({ type: 'ring', x, y, z, r0: 4, r1: R * 0.65, life: life * 0.8, col: hexRgb(cols[0]) });
  }
  cycleSkin() { this.cyclePreset(); }  // v0.2：MECH / N = 一键换整套 6 部件预设 A→B→C
  makeMech(kind, x, y) {
    const isP = kind === 'player', def = ENEMIES[kind];
    return {
      kind, type: kind, def, x, y, z: isP ? 0 : (def.hoverZ || 0), vx: 0, vy: 0, vz: 0,
      r: isP ? PLAYER.radius : def.radius, mass: isP ? 1 : def.mass, height: isP ? PLAYER.height : def.height,
      hp: isP ? PLAYER.hp : def.hp, maxHp: isP ? PLAYER.hp : def.hp,
      aim: 0, legAngle: 0, walk: 0, recoil: 0, flash: 0, grounded: true, invuln: 0, cd: rand(0.5, 1.5), charging: 0, t: rand(0, 10),
      assetLower: isP ? 'player_legs' : def.asset.lower, assetUpper: isP ? 'player_torso' : def.asset.upper,
      state: 'live', dead: false, hover: 0,
    };
  }

  // ---------------- 粒子 ----------------
  p(o) { if (this.particles.length > 900) this.particles.shift(); o.t = 0; o.vx ??= 0; o.vy ??= 0; o.vz ??= 0; this.particles.push(o); return o; }
  sparks(x, y, z, n, dir = null, speed = 160, up = 80) {
    for (let i = 0; i < n; i++) {
      const a = dir === null ? rand(0, TAU) : dir + rand(-0.9, 0.9), s = rand(0.3, 1) * speed;
      this.p({ type: 'spark', x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(-0.2, 1) * up + 20, life: rand(0.15, 0.4), g: 500 });
    }
  }
  explosion(x, y, z, big = false, debris = null) {
    const n = big ? 26 : 16;
    for (let i = 0; i < n; i++) { const a = rand(0, TAU), s = rand(10, big ? 120 : 80); this.p({ type: 'fire', x, y, z: z + rand(2, 14), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(10, 90), size: rand(5, big ? 14 : 10), life: rand(0.25, 0.6), g: -40, drag: 3 }); }
    for (let i = 0; i < n; i++) { const a = rand(0, TAU), s = rand(5, 50); this.p({ type: 'smoke', x, y, z: z + rand(4, 16), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(15, 50), size: rand(8, big ? 22 : 15), life: rand(0.8, 1.8), g: -10, drag: 1.5 }); }
    for (let i = 0; i < (big ? 14 : 8); i++) { const a = rand(0, TAU), s = rand(60, 200); this.p({ type: 'debris', x, y, z: z + 8, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(120, 300), size: rand(1.5, 3.5), spin: rand(0, TAU), vs: rand(-20, 20), life: rand(1.2, 2.2), g: WORLD.gravity, bounce: 0.4, col: (debris || ['#3a3f48', '#5b6472', '#2a2d33', '#7a2e26'])[i % (debris ? debris.length : 4)] }); }
    this.sparks(x, y, z + 10, big ? 22 : 12, null, 260, 220);
    this.p({ type: 'ring', x, y, z: 0.5, r0: 6, r1: big ? 70 : 46, life: 0.4, col: '255,170,80' });
    this.renderer?.scorch(x, y, big ? 34 : 22);
  }

  // ---------------- 打击感 ----------------
  freeze(t) { this.hitstop = Math.max(this.hitstop, t); }
  kickWorld(dx, dy, amount) { // 把世界方向换算成屏幕方向再给相机冲量
    const [rx, ry] = [dx * this.cam.cos + dy * this.cam.sin, (-dx * this.cam.sin + dy * this.cam.cos) * this.cam.squash];
    const l = Math.hypot(rx, ry) || 1; this.cam.kick(rx / l, ry / l, amount);
  }

  // ---------------- 主更新 ----------------
  update(dt) {
    const inp = this.input;
    // 开箱选择面板：冻结全部战斗模拟，只处理选择输入（F/G/Q/Esc）
    if (this.chestSelect) {
      if (inp.take('m')) this.hud?.toggleMute();
      this.updateChestSelect();
      inp.endFrame();
      return;
    }
    if (!(dt > 0)) return;
    // 全局按键（spec §4.1）：V / 1–3 视角 · Z/X 旋转 45°（Chase 下按住连续）· M 静音 · P 暂停（main.js）· R 重开（存活时长按 1s）· N 换套装（?debug=1）
    if (inp.take('v')) this.cam.cycle();
    if (inp.take('1')) this.cam.setView(0);
    if (inp.take('2')) this.cam.setView(1);
    if (inp.take('3')) this.cam.setView(2);
    const chase = this.cam.view.id === 'chase';
    if (inp.take('z') && !chase) this.cam.targetUserYaw -= Math.PI / 4;
    if (inp.take('x') && !chase) this.cam.targetUserYaw += Math.PI / 4;
    if (chase && inp.keys.has('z')) this.cam.targetUserYaw -= dt * 1.6;
    if (chase && inp.keys.has('x')) this.cam.targetUserYaw += dt * 1.6;
    if (inp.take('m')) this.hud?.toggleMute();
    if (inp.take('n') && (this.debug || this.input.touchMode)) this.cycleSkin();
    if (inp.take('l')) this.toggleLinked();
    if (inp.keys.has('r') && !this.player.dead) { this.restartHold = (this.restartHold || 0) + dt; if (this.restartHold >= 1) { this.restartHold = 0; this.reset(); return; } } else this.restartHold = 0;
    if (inp.take('r') && this.player.dead) { this.reset(); return; }

    const p = this.player;
    // 瞄准（屏幕空间 → 世界）
    const ox = this.cam.W / 2, oy = this.cam.H * this.cam.anchorY;
    const [psx, psy] = this.cam.project(p.x, p.y, p.z + PLAYER.chestZ, ox, oy);
    let aimScreenAngle = 0;
    this.aimTarget = null;
    if (inp.touch.aimOn) {
      const [ax, ay] = inp.touch.aim; const [wx, wy] = this.cam.screenDirToWorld(ax, ay);
      let ang = Math.atan2(wy, wx);
      // 触屏辅助瞄准：25°（+ 扫描头 8°）锥内最近的敌人
      const cone = (p.st?.aimAssist ?? 25) * Math.PI / 180;
      let best = null, bd = 1e9;
      for (const e of this.enemies) { if (e.dead || e.state === 'drop') continue; const d = Math.hypot(e.x - p.x, e.y - p.y); const da = Math.abs(((Math.atan2(e.y - p.y, e.x - p.x) - ang + Math.PI * 3) % TAU) - Math.PI); if (d < 420 && da < cone && d < bd) { bd = d; best = e; } }
      if (best) ang = Math.atan2(best.y - p.y, best.x - p.x);
      const dist = best ? bd : 220; this.aimTarget = best;
      this.aimWorld = [p.x + Math.cos(ang) * dist, p.y + Math.sin(ang) * dist, best ? best.z + best.def.height * 0.5 : PLAYER.chestZ];
      aimScreenAngle = Math.atan2(ax, -ay); this.aimScreen = null;
    } else if (inp.mouse.seen) {
      const [wx, wy] = this.cam.unproject(inp.mouse.x, inp.mouse.y, PLAYER.chestZ, ox, oy);
      this.aimWorld = [wx, wy, PLAYER.chestZ]; this.aimScreen = [inp.mouse.x, inp.mouse.y];
      aimScreenAngle = Math.atan2(inp.mouse.x - psx, -(inp.mouse.y - psy));
      if (Math.hypot(inp.mouse.x - psx, inp.mouse.y - psy) < 6 * this.cam.base) aimScreenAngle = 0;
    } else if (!this.aimWorld) this.aimWorld = [p.x, p.y - 100, PLAYER.chestZ];

    this.cam.update(dt, { x: p.x, y: p.y, lx: Math.cos(p.aim) * (p.dead ? 0 : 1), ly: Math.sin(p.aim) * (p.dead ? 0 : 1) }, aimScreenAngle);

    // 顿帧：冻结模拟，但相机震动继续
    if (this.hitstop > 0) { this.hitstop -= dt; return; } // 顿帧期间保留本帧按键（不 endFrame），避免冲刺 / 技能 / 换装输入被吞
    this.time += dt;
    const edt = this.chronoT > 0 ? dt * (p.equip.head?.stats.enemyTimeScale ?? 0.4) : dt; // 时间减速：只作用于敌机与敌弹

    if (!p.dead) this.updatePlayer(p, dt);
    else { this.deadT += dt; if (this.deadT > 1.1 && !this.gameOver) { this.gameOver = true; this.hud?.gameOver(true, this); } }
    this.updateWaves(dt);
    this.updateChests(dt);
    if (this.chestSelect) { inp.endFrame(); return; }
    this.updateLoot(dt);
    const wh = inp.takeWheel(); if (wh) this.cycleLootTarget(wh);
    if (inp.take('f') && !p.dead) this.interact('right_arm');
    if (inp.take('g') && !p.dead) this.interact('left_arm');
    if (this.chestSelect) { inp.endFrame(); return; }
    for (const e of this.enemies) this.updateEnemy(e, edt);
    this.separate();
    this.enemies = this.enemies.filter((e) => !e.removed);
    this.updateBullets(dt, edt);
    this.updateParticles(dt);
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }
    inp.endFrame();
  }
  toggleLinked() {
    this.linked = !this.linked;
    try { localStorage.setItem('mecha.fireMode', this.linked ? 'linked' : 'split'); } catch (e) { /* ignore */ }
    this.hint(this.linked ? '联动射击：LMB 双手远程' : '分手射击：LMB 左 / RMB 右');
  }
  /** 本帧左右手扳机：桌面 LMB/RMB（联动：LMB → 双手远程）；触屏右摇杆 > 0.5 自动开火 + L-ARM / R-ARM 按住 */
  triggers(p) {
    const inp = this.input, m = inp.mouse, T = {}, auto = inp.touch.aimMag > 0.5 || !!this.autoFire;
    for (const h of HANDS) {
      const part = p.equip[h], fm = part?.fireMode, isL = h === 'left_arm';
      let down = isL ? m.l : m.r, pressed = isL ? m.lp : m.rp;
      if (this.linked && RANGED.has(fm)) { down = down || m.l; pressed = pressed || m.lp; }
      if (inp.touch[isL ? 'larm' : 'rarm']) down = true;
      let touchAuto = false;
      if (auto && fm) {
        if (AUTO_TOUCH.has(fm)) down = true;
        else if (fm === 'lockon') { down = true; touchAuto = true; }
        else if (fm === 'melee') { const R = (part.stats.reach3 ?? part.stats.reach ?? 34) + 12; touchAuto = this.enemies.some((e) => !e.dead && e.state !== 'drop' && Math.hypot(e.x - p.x, e.y - p.y) < R + e.r); }
      }
      if (this.forceFire?.[h]) down = true;
      T[h] = { down, pressed, touchAuto };
    }
    return T;
  }

  updatePlayer(p, dt) {
    const inp = this.input, S = p.st, K = S.pk;
    const [mx, my] = inp.moveVec();
    const [wx, wy] = this.cam.screenDirToWorld(mx, my);
    const red = p.redline ? (S.passiveDef?.effect?.speedMul || 1) : 1;
    const speed = S.speed * (p.moveMul ?? 1) * red * (p.stealth > 0 ? (p.equip.head.stats.stealthSpeedMul || 1.3) : 1) * (p.driftT > 0 ? S.legsB.special.drift.boostMul : 1);
    const ctrl = p.grounded ? 1 : (p.diving ? PLAYER.dive.airControl : S.airControl);
    const tvx = wx * speed, tvy = wy * speed;
    if (!(p.dashT > 0)) {
      const ax = tvx - p.vx, ay = tvy - p.vy, al = Math.hypot(ax, ay), maxA = S.accel * ctrl * dt;
      if (al > maxA && al > 1e-6) { p.vx += (ax / al) * maxA; p.vy += (ay / al) * maxA; } else { p.vx = tvx; p.vy = tvy; }
    }
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > speed * 1.05 && !(p.dashT > 0)) { const k = Math.exp(-dt * S.friction); p.vx *= k; p.vy *= k; }
    // 悬浮腿 drift：高速急转 → 短暂加速
    if (S.legSpecial === 'drift') {
      const D = S.legsB.special.drift; p.driftCd = Math.max(0, (p.driftCd || 0) - dt); p.driftT = Math.max(0, (p.driftT || 0) - dt);
      if (sp > D.minSpeed && Math.hypot(wx, wy) > 0.5 && p.driftCd <= 0 && Math.abs(angDiff(Math.atan2(p.vy, p.vx), Math.atan2(wy, wx))) > D.angleDeg * Math.PI / 360) { p.driftT = D.time; p.driftCd = D.cd; this.tel('drifts'); }
    }
    if (Math.hypot(wx, wy) > 0.1 && !(p.dashT > 0)) p.legAngle = angLerp(p.legAngle, Math.atan2(wy, wx), 1 - Math.exp(-dt * S.turn));
    if (p.grounded && sp > 10) p.walk += dt * sp * 0.085;
    // 上半身瞄准（独立旋转；光束开火时转向变慢）
    const [tx, ty] = this.aimWorld;
    const slew = Object.values(p.arms).some((A) => A?.beam) ? 0.6 : 1;
    p.aim = angLerp(p.aim, Math.atan2(ty - p.y, tx - p.x), 1 - Math.exp(-dt * 22 * slew));

    // E/Q 头部技能 · Shift 背包 · C 俯冲 · Space 腿部基础跳（所有背包通用，耗能 jumpCost）
    if (inp.take('e') || inp.take('q')) this.skillPress();
    if (inp.takeUp('e') || inp.takeUp('q')) this.skillRelease();
    if (inp.take('shift')) this.packPress();
    if (inp.take('c')) this.tryDive(p);
    if (inp.take(' ')) {
      const blink = S.legSpecial === 'blink_hop' && this.time - (p.landT ?? -9) < 0.15;
      if (p.grounded && (p.energy >= S.jumpCost || blink)) {
        p.vz = S.jumpVz; p.grounded = false; if (!blink) p.energy -= S.jumpCost; p.jumpT = 0; this.jumps = (this.jumps || 0) + 1; if (blink) this.tel('blinkHops');
        this.sfx.jet(); this.cam.shake(0.12);
        for (let i = 0; i < 14; i++) { const a = rand(0, TAU), s = rand(40, 110); this.p({ type: 'smoke', x: p.x, y: p.y, z: p.z + 1, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(5, 25), size: rand(6, 12), life: rand(0.5, 0.9), drag: 3, col: '120,116,108', alpha: 0.5 }); }
        this.landRing(p.x, p.y, p.z + 0.5, 30, 0.3);
      } else if (p.grounded) this.hint('能量不足');
    }
    // 喷射背包：空中按住 Space 持续推力（vz < 150 时 +980/s²，z ≥ zCeil 72 失效）
    const isJet = S.packType === 'jet';
    p.thrusting = isJet && !p.grounded && !p.diving && !p.bladeDive && inp.jumpHeld() && p.energy > 0 && p.vz < K.thrustVzCap && p.z < K.zCeil;
    if (p.thrusting) { p.vz += K.thrust * dt; p.energy -= K.thrustDrain * dt; this.sfx.thrust(); this.tel('thrustTime', dt); p.jetLift = true; }
    // 推力 / 爆发升空的硬上限：剩余上升速度不超过到 zCeil(72) 的抛物线速度 → 顶点 ≤ 72（腿部基础跳不受影响）
    if (isJet && p.jetLift && p.vz > 0) p.vz = Math.min(p.vz, Math.sqrt(2 * WORLD.gravity * Math.max(0, K.zCeil - p.z)));
    if (p.grounded) p.jetLift = false;
    p.maxZ = Math.max(p.maxZ || 0, p.z);
    if (p.diving || p.bladeDive) {
      for (let i = 0; i < 4; i++) this.p({ type: 'flame', x: p.x + rand(-5, 5), y: p.y + rand(-5, 5), z: p.z + rand(10, 26), vx: rand(-30, 30), vy: rand(-30, 30), vz: rand(60, 160), size: rand(3, 6), life: rand(0.12, 0.25), cols: p.bladeDive ? ['#FFFFFF', p.pal.slash, '#7A1CFF'] : undefined });
      this.p({ type: 'smoke', x: p.x, y: p.y, z: p.z + 12, vz: 30, size: rand(6, 10), life: 0.5, drag: 2, col: '150,200,230', alpha: 0.35 });
    }
    p.jetVis = isJet && !p.grounded && !p.diving && (p.thrusting || p.vz > 60);
    if (p.jetVis) {
      const c = Math.cos(p.aim), s = Math.sin(p.aim), noz = p.parts.backpack?.nozzles || [[-10, 0, 3]];
      for (const n of noz) {
        const bx = p.x + c * n[0] - s * n[1], by = p.y + s * n[0] + c * n[1], bz = p.z + p.hoverZ + p.upperZ + n[2];
        for (let i = 0; i < 2; i++) this.p({ type: 'flame', cols: p.pal.jet_flame, x: bx + rand(-1.5, 1.5), y: by + rand(-1.5, 1.5), z: bz, vx: p.vx * 0.3 + rand(-20, 20), vy: p.vy * 0.3 + rand(-20, 20), vz: rand(-220, -140), size: rand(2.5, 5), life: rand(0.12, 0.26), g: 0 });
      }
      if (Math.random() < 0.4) this.p({ type: 'smoke', x: p.x - c * 10, y: p.y - s * 10, z: p.z + 6, vx: rand(-15, 15), vy: rand(-15, 15), vz: rand(-60, -20), size: rand(5, 9), life: rand(0.4, 0.8), drag: 2 });
    }
    // 能量：只在着地时回复（熔炉过载 ×1.5）
    if (p.grounded && !(p.dashT > 0)) p.energy = Math.min(p.energyMax, p.energy + S.energyRegen * (p.overloadT > 0 ? 1.5 : 1) * dt);
    this.updatePack(p, dt);
    this.updateSkill(p, dt, inp.skillHeld());
    this.updateDefense(p, dt);

    // 积分 + 碰撞
    p.x += p.vx * dt; p.y += p.vy * dt;
    this.world.collide(p);
    const prevZ = p.z;
    const vz0 = p.vz; p.vz -= WORLD.gravity * dt; p.z += (vz0 + p.vz) * 0.5 * dt; // 梯形积分：顶点 = vz²/2g（精确）
    const surf = this.world.surfaceAt(p.x, p.y, Math.max(prevZ, p.z, 0) + 0.5, p.r);
    if (p.z <= surf) {
      const impact = -p.vz;
      p.z = surf; p.vz = 0;
      if (!p.grounded) {
        p.grounded = true; p.landT = this.time;
        if (p.bladeDive) this.bladeLand(p);
        else if (p.diving) { p.diving = false; this.diveSlam(p, impact); }
        else if (impact > S.slamMinVz) this.slam(p, impact);
        else if (impact > 60) { this.sfx.clank(); this.cam.shake(0.08); }
        if (p.equip.legs.def.behavior.crush && impact > 120) this.crush(p);
      }
    } else if (p.z > surf + 0.5) p.grounded = false;
    p.x = Math.max(p.r, Math.min(WORLD.w - p.r, p.x)); p.y = Math.max(p.r, Math.min(WORLD.h - p.r, p.y));
    p.flash = Math.max(0, p.flash - dt); p.invuln = Math.max(0, p.invuln - dt);

    // 左右手武器（各自冷却 / 热量 / 状态机）
    this.updateArms(p, dt, this.triggers(p));
  }
  crush(p) {
    const C = p.equip.legs.def.behavior.crush; if (this.time - (p.crushT ?? -9) < C.cd) return; p.crushT = this.time;
    for (const e of this.enemies) { if (e.dead || e.state === 'drop') continue; const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < p.r + e.r + 4) { this.damageEnemy(e, C.dmg, (e.x - p.x) / (d || 1), (e.y - p.y) / (d || 1), 260, { slam: true }); this.tel('crushes'); } }
  }

  /** C / SLAM：空中俯冲重击（v0.2 起所有背包可用：z ≥ 14 且能量 ≥ 15） */
  canDive(p = this.player) { return !p.dead && !p.grounded && !p.diving && !p.bladeDive && p.z >= PLAYER.dive.minZ && p.energy >= PLAYER.dive.cost; }
  tryDive(p) {
    if (!this.canDive(p)) { if (!p.dead) this.hint(p.grounded || p.z < PLAYER.dive.minZ ? '先起跳再 SLAM' : '能量不足'); return false; }
    const d = PLAYER.dive;
    p.diving = true; p.vz = d.vz; p.energy -= d.cost; p.diveFromZ = p.z;
    this.freeze(0.03); this.cam.kick(0, -1, 0.6); this.sfx.dive?.();
    this.p({ type: 'ring', x: p.x, y: p.y, z: p.z + 6, r0: 4, r1: 26, life: 0.25, col: '120,220,255' });
    return true;
  }
  diveSlam(p, impact) {
    const d = PLAYER.dive, h = Math.max(0, (p.diveFromZ || 0) - p.z), k = Math.min(1, 0.55 + h / 140), sm = p.st.shockMul;
    // 霰弹持握时俯冲冲击 +50%
    const sg = HANDS.some((hd) => p.equip[hd]?.fireMode === 'shotgun') ? 1.5 : 1;
    const R = d.radius * (0.8 + 0.2 * k) * Math.sqrt(sm), dmg = Math.round((d.dmg * k + 20) * sm * sg);
    this.landRing(p.x, p.y, p.z + 0.5, R, 0.5, true);
    this.p({ type: 'ringsprite', x: p.x, y: p.y, z: p.z + 0.5, R: R * 0.45, row: p.row, life: 0.3 });
    this.p({ type: 'ring', x: p.x, y: p.y, z: p.z + 0.5, r0: 4, r1: R * 0.4, life: 0.3, col: '255,255,255' });
    for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU + rand(-0.08, 0.08), s = rand(140, 260); this.p({ type: 'smoke', x: p.x + Math.cos(a) * 10, y: p.y + Math.sin(a) * 10, z: p.z + 1, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(5, 40), size: rand(8, 15), life: rand(0.6, 1.1), drag: 3.2, col: '135,128,118', alpha: 0.6 }); }
    for (let i = 0; i < 16; i++) { const a = rand(0, TAU); this.p({ type: 'debris', x: p.x, y: p.y, z: p.z + 2, vx: Math.cos(a) * rand(60, 200), vy: Math.sin(a) * rand(60, 200), vz: rand(160, 320), size: rand(1.2, 2.8), spin: rand(0, TAU), vs: rand(-20, 20), life: rand(1, 1.8), g: WORLD.gravity, bounce: 0.35, col: '#5a5650' }); }
    for (let i = 0; i < 10; i++) this.p({ type: 'fire', x: p.x + rand(-8, 8), y: p.y + rand(-8, 8), z: p.z + rand(1, 6), vx: rand(-60, 60), vy: rand(-60, 60), vz: rand(20, 80), size: rand(6, 11), life: rand(0.2, 0.4), drag: 4 });
    this.sparks(p.x, p.y, p.z + 2, 30, null, 340, 260);
    this.renderer?.scorch(p.x, p.y, 30 + 12 * k, 0.6);
    this.renderer?.crack?.(p.x, p.y, R * 0.45);
    let hits = 0, launched = 0;
    for (const e of this.enemies) {
      if (e.dead || e.state === 'drop') continue;
      const dx = e.x - p.x, dy = e.y - p.y, dist = Math.hypot(dx, dy);
      if (dist < R + e.r && Math.abs(e.z - p.z) < 30 && !this.world.lineBlocked(p.x, p.y, p.z + 6, e.x, e.y, e.z + 6)) {
        const f = 1 - (dist / (R + e.r)) * 0.5; hits++;
        this.damageEnemy(e, dmg, dx / (dist || 1), dy / (dist || 1), d.knockback * f, { slam: true });
        e.vz = (e.def.elite ? 0.35 : 1) * d.launch * f; launched++;
      }
    }
    this.cam.shake(d.shake); this.cam.kick(0, 1, 2.6);
    this.freeze(d.hitstop + (hits ? 0.02 : 0)); this.sfx.diveSlam?.(); this.hud?.slamFlash?.();
    this.lastDiveSlam = { t: this.time, R, hits, dmg, launched, fromZ: Math.round(p.diveFromZ || 0), impactVz: Math.round(impact) };
  }
  /** 普通重落地冲击（DMG_SCALE ×10：20–60，× 腿部 landingShockMul） */
  slam(p, impact) {
    const k = Math.min(1, (impact - p.st.slamMinVz) / 220), sm = p.st.shockMul;
    const R = (62 + 70 * k) * Math.sqrt(sm), dmg = (20 + Math.round(40 * k)) * sm;
    this.landRing(p.x, p.y, p.z + 0.5, R, 0.4, true);
    for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU + rand(-0.1, 0.1), s = rand(80, 170) * (0.6 + k); this.p({ type: 'smoke', x: p.x + Math.cos(a) * 8, y: p.y + Math.sin(a) * 8, z: p.z + 1, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(5, 30), size: rand(7, 13), life: rand(0.5, 1.0), drag: 3.5, col: '128,122,112', alpha: 0.55 }); }
    for (let i = 0; i < 10; i++) { const a = rand(0, TAU); this.p({ type: 'debris', x: p.x, y: p.y, z: p.z + 2, vx: Math.cos(a) * rand(40, 140), vy: Math.sin(a) * rand(40, 140), vz: rand(100, 220), size: rand(1, 2.2), spin: rand(0, TAU), vs: rand(-15, 15), life: rand(0.8, 1.4), g: WORLD.gravity, bounce: 0.35, col: '#5a5650' }); }
    if (p.z < 1) this.renderer?.scorch(p.x, p.y, 18 + 14 * k, 0.35);
    for (const e of this.enemies) {
      if (e.dead || e.state === 'drop') continue;
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
      if (d < R + e.r && Math.abs(e.z - p.z) < 26) {
        const f = 1 - d / (R + e.r) * 0.5;
        this.damageEnemy(e, dmg, dx / (d || 1), dy / (d || 1), (360 + 260 * k) * f, { slam: true });
        if (e.type !== 'heavy') e.vz = 150 * f;
      }
    }
    this.cam.shake(0.45 + 0.4 * k); this.cam.kick(0, 1, 1.6);
    this.freeze(FEEL.hitstopSlam); this.sfx.slam(0.7 + 0.3 * k);
    this.tel('slams');
  }

  /** 对敌伤害（o：{ hand, crit, burn, slam, shot, kbCap, noCritFx }；兼容旧签名 o = canCrit 布尔） */
  damageEnemy(e, dmg, dx, dy, kb, o = {}) {
    if (e.dead) return;
    if (typeof o === 'boolean') o = { slam: !o };
    const p = this.player;
    let chance = o.slam ? 0 : (p.st?.critChance ?? 0.1) + (o.crit || 0) + (e.marked > 0 ? e.markCrit || 0 : 0), mul = e.marked > 0 ? e.markMul || 2 : 2;
    const crit = Math.random() < chance;
    if (crit) dmg *= mul;
    if (o.shot) { if (e.kbShot !== o.shot) { e.kbShot = o.shot; e.kbSum = 0; } const room = Math.max(0, (o.kbCap ?? 1e9) - e.kbSum); kb = Math.min(kb, room); e.kbSum += kb; }
    this.dmgDealt = (this.dmgDealt || 0) + dmg;
    if (o.hand) { this.tel('hits_' + o.hand); this.tel('dmg_' + o.hand, dmg); }
    e.hp -= dmg; if (o && o.noCritFx) { if ((e.tickN = (e.tickN || 0) + 1) % 4 === 0) e.flash = 0.04; } else e.flash = 0.052; // 持续光束 / 无人机激光：间歇闪白，避免整只敌机常亮
    e.vx += (dx * kb) / e.mass; e.vy += (dy * kb) / e.mass;
    if (o.burn) e.burn = { dps: o.burn[0], t: o.burn[1] };
    this.onDamageDealt(dmg);
    if (!o.noCritFx || crit) this.sfx.hit(crit);
    if (!o.silent) this.p({ type: 'dmg', text: String(Math.round(dmg)), x: e.x + rand(-4, 4), y: e.y, z: e.z + e.def.height + 4, vz: 46, life: 0.55, crit });
    if (crit) { this.freeze(FEEL.hitstopCrit); this.tel('crits'); }
    if (e.type === 'heavy' && !o.slam) this.cam.shake(0.04);
    if (e.hp <= 0) this.killEnemy(e, dx, dy);
  }
  killEnemy(e, dx, dy) {
    e.dead = true; e.removed = true;
    const big = e.type === 'heavy';
    const ex = assets.vfx.palette?.explosion;
    this.explosion(e.x, e.y, e.z, big, ex?.['debris_' + e.type] || ex?.debris_mech);
    this.sfx.explode(big);
    this.freeze(big ? FEEL.hitstopKill + 0.02 : FEEL.hitstopKill);
    this.cam.shake(big ? 0.6 : 0.3); this.kickWorld(dx, dy, big ? 1.4 : 0.8);
    if (e.def.elite) this.eliteDrop(e);
    const p = this.player; if (p.st?.healOnKill && !p.dead) p.hp = Math.min(p.maxHp, p.hp + p.st.healOnKill);
    this.kills++; this.combo++; this.comboT = 2.6; this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.score += e.def.score * (1 + Math.floor(this.combo / 3));
    if (this.combo >= 2) this.p({ type: 'text', text: `${this.combo} COMBO`, x: e.x, y: e.y, z: e.z + e.def.height + 14, vz: 30, life: 0.8 });
  }

  // ---------------- 波次 ----------------
  updateWaves(dt) {
    for (const m of this.spawnMarks) m.t += dt;
    this.spawnMarks = this.spawnMarks.filter((m) => m.t < m.T);
    if (this.spawnQueue.length) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) { this.spawnT = 0.45; this.spawnEnemy(this.spawnQueue.shift()); }
      return;
    }
    if (this.enemies.length === 0 && !this.player.dead) {
      // 波次保底：该波期间一个箱子都没刷过 → 清场立刻补一个
      if (this.wave > 0 && !this.waveCrateChecked) { this.waveCrateChecked = true; if (this.chestsSpawned === this.waveStartChests && this.unopened() < catalog.data.crate.maxUnopened) { this.spawnChest(); this.tel('waveCrates'); } }
      this.waveBreak -= dt;
      if (this.waveBreak <= 0) this.startWave(this.wave + 1);
    }
  }
  startWave(n) {
    this.wave = n; this.waveBreak = 2.4; this.waveStartChests = this.chestsSpawned; this.waveCrateChecked = false;
    const row = WAVES[n - 1] || { ripper: 2 + n, bastion: 1 + Math.floor(n / 2), heavy: Math.floor((n - 1) / 2) };
    const q = [];
    for (const [t, c] of Object.entries(row)) for (let i = 0; i < c; i++) q.push(t);
    // 保证 ripper 和 bastion 都排在前面出场，精英最后
    this.spawnQueue = q.sort((a, b) => (a === 'heavy') - (b === 'heavy') || Math.random() - 0.5); this.spawnT = 0.3;
    if (n > 1) { this.player.hp = Math.min(this.player.maxHp, this.player.hp + 15); this.player.energy = this.player.energyMax; this.player.shield = this.player.maxShield; }
    this.hud?.banner(`WAVE ${n}`); this.sfx.wave();
  }
  findSpawn(r, minD = 240, maxD = 480) {
    const p = this.player;
    for (let k = 0; k < 60; k++) {
      const a = rand(0, TAU), d = rand(minD, maxD), x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
      if (x < 40 || y < 40 || x > WORLD.w - 40 || y > WORLD.h - 40) continue;
      let ok = true; for (const o of this.world.near(x, y, r + 6)) if (x + r + 4 > o.x && x - r - 4 < o.x + o.w && y + r + 4 > o.y && y - r - 4 < o.y + o.d) ok = false;
      if (ok) return [x, y];
    }
    return [WORLD.w * Math.random(), 60];
  }
  spawnEnemy(type, at = null) {
    const def = ENEMIES[type];
    const [x, y] = at || this.findSpawn(def.radius);
    const e = this.makeMech(type, x, y);
    e.state = 'drop'; e.z = 160; e.vz = -40; e.aim = Math.atan2(this.player.y - y, this.player.x - x); e.legAngle = e.aim;
    this.enemies.push(e); this.spawnMarks.push({ x, y, t: 0, T: 0.9 });
    return e;
  }

  // ---------------- 敌人 ----------------
  updateEnemy(e, dt) {
    if (e.dead) return;
    const p = this.enemyTarget(e), def = e.def;
    e.t += dt; e.flash = Math.max(0, e.flash - dt);
    if (e.burn && e.state !== 'drop') { e.burn.t -= dt; this.damageEnemy(e, e.burn.dps * dt, 0, 0, 0, { slam: true, noCritFx: true, silent: true }); if (Math.random() < 0.3) this.p({ type: 'fire', x: e.x + rand(-4, 4), y: e.y + rand(-4, 4), z: e.z + rand(2, e.def.height), vz: rand(20, 50), size: rand(3, 5), life: 0.25, g: -30 }); if (e.burn.t <= 0) e.burn = null; if (e.dead) return; }
    const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    if (e.state === 'drop') {
      e.vz -= WORLD.gravity * dt * 0.8; e.z += e.vz * dt;
      const base = def.hoverZ || 0;
      if (e.z <= base) {
        e.z = base; e.vz = 0; e.state = 'live';
        this.p({ type: 'ring', x: e.x, y: e.y, z: 0.5, r0: 4, r1: e.r * 2.5, life: 0.3, col: '255,120,90' });
        for (let i = 0; i < 10; i++) { const a = rand(0, TAU); this.p({ type: 'smoke', x: e.x, y: e.y, z: 1, vx: Math.cos(a) * 70, vy: Math.sin(a) * 70, vz: 10, size: rand(5, 10), life: 0.6, drag: 3, col: '120,116,108' }); }
        if (e.type === 'heavy') { this.cam.shake(0.2); this.sfx.slam(0.4); }
      }
      return;
    }
    let tvx = 0, tvy = 0;
    const toward = Math.atan2(dy, dx);
    if (e.marked > 0) e.marked -= dt;
    if (e.stun > 0) { // EMP 麻痹：停止一切行动，电弧火花
      e.stun -= dt; e.warn = false; e.telegraph = 0; e.burstLeft = 0;
      if (Math.random() < 0.35) this.p({ type: 'spark', x: e.x + rand(-6, 6), y: e.y + rand(-6, 6), z: e.z + rand(4, e.def.height), vx: rand(-60, 60), vy: rand(-60, 60), vz: rand(20, 80), life: 0.15, g: 0, col: 'emp' });
      const k = 1 - Math.exp(-dt * 6); e.vx += (0 - e.vx) * k; e.vy += (0 - e.vy) * k;
      e.x += e.vx * dt; e.y += e.vy * dt; this.world.collide(e);
      if (e.vz !== 0 || e.z > 0.5) { e.vz -= WORLD.gravity * dt; e.z += e.vz * dt; const sf = this.world.surfaceAt(e.x, e.y, e.z + 0.5, e.r); if (e.z <= sf) { e.z = sf; e.vz = 0; } }
      return;
    }
    e.aim = angLerp(e.aim, toward, 1 - Math.exp(-dt * (e.type === 'bastion' ? 4 : 7)));
    if (e.type === 'ripper') {
      const P = def.pounce;
      e.cd -= dt; e.warn = false;
      if (e.mode === 'windup') {               // 扑击前摇：停住 + 危险红闪烁
        e.modeT -= dt; e.warn = true; tvx = 0; tvy = 0; e.aim = toward;
        if (e.modeT <= 0) { e.mode = 'pounce'; e.modeT = P.time; e.px = ux; e.py = uy; this.sfx.pounce?.(); }
      } else if (e.mode === 'pounce') {        // 突进
        e.modeT -= dt; tvx = e.px * P.speed; tvy = e.py * P.speed; e.vx = tvx; e.vy = tvy;
        if (Math.random() < 0.6) this.p({ type: 'smoke', x: e.x, y: e.y, z: 1, vz: 8, size: 5, life: 0.35, col: '120,90,80' });
        if (e.modeT <= 0) { e.mode = 'recover'; e.modeT = 0.45; }
      } else if (e.mode === 'recover') { e.modeT -= dt; tvx = ux * def.speed * 0.3; tvy = uy * def.speed * 0.3; if (e.modeT <= 0) e.mode = null; }
      else {
        const zig = Math.sin(e.t * 4) * 0.45;
        tvx = (ux - uy * zig) * def.speed; tvy = (uy + ux * zig) * def.speed;
        if (d < P.range && d > 18 && e.cd <= 0 && Math.abs(p.z - e.z) < 18) { e.mode = 'windup'; e.modeT = P.windup; e.cd = 1.4; }
      }
      if (e.mode !== 'windup' && Math.hypot(e.vx, e.vy) > 5) e.aim = e.legAngle = Math.atan2(e.vy, e.vx);
      if (d < e.r + p.r + 3 && Math.abs(p.z - e.z) < 14 && (e.hitCd || 0) <= 0) {
        e.hitCd = def.contactCd; this.hurtTarget(p, def.contactDmg * (e.mode === 'pounce' ? 1.5 : 1), ux, uy, e.mode === 'pounce' ? 320 : 200, e.mode === 'pounce' ? 'pounce' : 'contact');
        e.vx -= ux * 240; e.vy -= uy * 240; if (e.mode === 'pounce') { e.mode = 'recover'; e.modeT = 0.5; }
        this.sparks(e.x + ux * e.r, e.y + uy * e.r, e.z + 6, 10, toward + Math.PI, 160, 80);
      }
      e.hitCd = (e.hitCd || 0) - dt;
    } else if (e.type === 'bastion') {
      const [near, far] = def.preferred, strafe = Math.sin(e.t * 0.6 + e.r) > 0 ? 1 : -1;
      if (d < near) { tvx = -ux * def.speed; tvy = -uy * def.speed; }
      else if (d > far) { tvx = ux * def.speed; tvy = uy * def.speed; }
      else { tvx = -uy * strafe * def.speed * 0.6; tvy = ux * strafe * def.speed * 0.6; }
      const turret = assets.stacks[e.assetUpper], muz = turret?.muzzles?.length ? turret.muzzles : [[11, 0, 7.5]];
      const ca = Math.cos(e.aim), sa = Math.sin(e.aim), mount = turret?.mountZ ?? 7.5;
      const mw = (m) => [e.x + ca * m[0] - sa * m[1], e.y + sa * m[0] + ca * m[1], e.z + mount + m[2]];
      e.muzzleWorld = mw(muz[0]);
      e.warn = false;
      if (e.telegraph > 0) {                    // 开火前 0.5s：炮口危险红 + 1px 瞄准线
        tvx *= 0.25; tvy *= 0.25; e.warn = true; e.telegraph -= dt;
        e.laserX = p.x; e.laserY = p.y; e.laserZ = p.z + PLAYER.chestZ;
        if (e.telegraph <= 0) { e.burstLeft = def.burst; e.burstT = 0; }
      } else if (e.burstLeft > 0) {
        tvx *= 0.25; tvy *= 0.25; e.burstT -= dt;
        if (e.burstT <= 0) {
          e.burstT = def.burstInterval; e.burstLeft--;
          const [mx, my, mz] = mw(muz[e.burstLeft % muz.length]), L = Math.hypot(p.x - mx, p.y - my) || 1;
          this.bullets.push({ x: mx, y: my, z: mz, vx: ((p.x - mx) / L) * def.bulletSpeed, vy: ((p.y - my) / L) * def.bulletSpeed, vz: ((p.z + PLAYER.chestZ - mz) / L) * def.bulletSpeed, life: 1.6, dmg: def.bulletDmg, enemy: true, kb: 140 });
          this.p({ type: 'flash', x: mx, y: my, z: mz, ang: e.aim, size: 3.2, life: 0.07, row: 3 });
          e.recoil = 3; this.sfx.enemyGun(false);
          if (e.burstLeft === 0) e.cd = def.cooldown + rand(0, 0.7);
        }
      } else {
        e.cd -= dt;
        if (e.cd <= (this.player.st?.telegraphLead || 0) && d < 420 && !p.blind) e.warn = true;
        if (e.cd <= 0 && d < 420 && !p.blind) { e.telegraph = def.telegraph; this.sfx.charge(); }
      }
    } else if (e.type === 'heavy') {
      if (d > 80) { tvx = ux * def.speed; tvy = uy * def.speed; }
      e.cd -= dt;
      const torso = assets.stacks[e.assetUpper];
      if (e.cd <= 0 && d < 420 && !p.blind) {
        e.cd = def.cooldown + rand(0, 0.6);
        const mz = e.z + (torso?.mountZ ?? 11) + 6;
        for (const side of [-1, 1]) for (let k = -1; k <= 1; k++) {
          const a = e.aim + k * 0.16, ox = e.x + Math.cos(e.aim) * 18 - Math.sin(e.aim) * side * 15, oy = e.y + Math.sin(e.aim) * 18 + Math.cos(e.aim) * side * 15;
          const L = Math.hypot(p.x - ox, p.y - oy) || 1;
          this.bullets.push({ x: ox, y: oy, z: mz, vx: Math.cos(a) * def.bulletSpeed, vy: Math.sin(a) * def.bulletSpeed, vz: ((p.z + PLAYER.chestZ - mz) / L) * def.bulletSpeed, life: 2.2, dmg: def.bulletDmg, enemy: true, heavy: true, kb: 160 });
          if (k === 0) this.p({ type: 'flash', x: ox, y: oy, z: mz, ang: e.aim, size: 4.5, life: 0.09, row: 3 });
        }
        e.recoil = 5; this.sfx.enemyGun(true);
      }
      e.stompCd = (e.stompCd || 0) - dt;
      if (d < e.r + p.r + 16 && e.stompCd <= 0 && p.z < 14) {
        e.stompCd = 2.2;
        this.p({ type: 'ring', x: e.x, y: e.y, z: 0.5, r0: 6, r1: 60, life: 0.4, col: '255,140,80' });
        this.hurtTarget(p, def.stompDmg, ux, uy, 420, 'stomp'); this.sfx.slam(0.6);
      }
    }
    e.recoil = (e.recoil || 0) * Math.exp(-dt * 10);
    // 速度：目标速度 + 外力击退衰减
    const k = 1 - Math.exp(-dt * 6);
    e.vx += (tvx - e.vx) * k; e.vy += (tvy - e.vy) * k;
    if (Math.hypot(tvx, tvy) > 5) e.legAngle = angLerp(e.legAngle, Math.atan2(tvy, tvx), 1 - Math.exp(-dt * 6));
    const sp = Math.hypot(e.vx, e.vy); if (sp > 8) e.walk += dt * sp * (e.type === 'heavy' ? 0.06 : 0.09);
    e.x += e.vx * dt; e.y += e.vy * dt;
    // z：悬浮机保持高度，地面机受重力（被震荡波掀起会落回）
    const base = def.hoverZ || 0;
    const surf = this.world.surfaceAt(e.x, e.y, e.z + Math.max(0, -e.vz * dt) + 0.5, e.r);
    if (e.vz !== 0 || e.z > surf + base + 0.5) { e.vz -= WORLD.gravity * dt; e.z += e.vz * dt; if (e.z <= surf + base) { e.z = surf + base; e.vz = 0; } }
    e.grounded = e.z <= surf + base + 0.5;
    this.world.collide(e);
    e.x = Math.max(e.r, Math.min(WORLD.w - e.r, e.x)); e.y = Math.max(e.r, Math.min(WORLD.h - e.r, e.y));
  }
  /** 敌机目标：全息诱饵（嘲讽 300u）> 隐身中丢失目标（打向最后位置附近、不开火）> 玩家 */
  enemyTarget(e) {
    const p = this.player, D = this.decoy;
    if (D && Math.hypot(D.x - e.x, D.y - e.y) < D.taunt) return D;
    if (p.stealth > 0) return e.lost || (e.lost = { x: p.x + rand(-70, 70), y: p.y + rand(-70, 70), z: 0, r: 10, blind: true });
    e.lost = null; return p;
  }
  hurtTarget(T, dmg, dx, dy, kb, kind) {
    if (T === this.decoy) { T.hp -= dmg; T.flash = 0.05; this.sparks(T.x, T.y, T.z + 12, 5, null, 140, 80); return 'decoy'; }
    if (T.blind) return 'miss';
    return this.hurtPlayer(dmg, dx, dy, kb, kind);
  }
  separate() {
    const all = [this.player, ...this.enemies];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j]; if (a.dead || b.dead || a.state === 'drop' || b.state === 'drop') continue;
      if (Math.abs(a.z - b.z) > 20) continue; // 跳在空中可越过敌人
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), m = a.r + b.r;
      if (d > 0 && d < m) { const push = (m - d) / 2, nx = dx / d, ny = dy / d, wa = b.mass / (a.mass + b.mass), wb = 1 - wa; a.x -= nx * push * 2 * wa; a.y -= ny * push * 2 * wa; b.x += nx * push * 2 * wb; b.y += ny * push * 2 * wb; }
    }
  }

  // ---------------- 子弹（真实 z 高度，被障碍物拦截；抛物线导弹 + 溅射；穿透；霰弹衰减；可击碎宝箱 / 打诱饵 / 被举盾格挡） ----------------
  updateBullets(dt, edt = dt) {
    const out = [];
    for (const b of this.bullets) {
      if (b.life <= 0) continue;
      const bdt = b.enemy ? edt : dt;
      if (b.delay > 0) { b.delay -= bdt; out.push(b); continue; }
      if (b.missile) this.steerMissile(b, bdt);
      const sp = Math.hypot(b.vx, b.vy, b.vz), steps = Math.max(1, Math.ceil((sp * bdt) / 5)), h = bdt / steps;
      let alive = b.life > 0;
      for (let s = 0; s < steps && alive; s++) {
        b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
        const o = this.world.solidAt(b.x, b.y, b.z);
        if (o) {
          alive = false; const back = Math.atan2(-b.vy, -b.vx);
          if (b.missile) { this.missileBoom(b); break; }
          this.sparks(b.x - b.vx * h, b.y - b.vy * h, b.z, b.enemy ? 5 : 7, back, 170, 120);
          this.p({ type: 'flash', x: b.x - b.vx * h, y: b.y - b.vy * h, z: b.z, ang: back, size: 2, life: 0.05 });
          if (!b.enemy && Math.random() < 0.5) this.sfx.clank();
          break;
        }
        if (b.z <= 0) { alive = false; if (b.missile) { this.missileBoom(b); break; } this.sparks(b.x, b.y, 0.5, 4, Math.atan2(b.vy, b.vx), 120, 60); this.p({ type: 'smoke', x: b.x, y: b.y, z: 1, vz: 10, size: 4, life: 0.4, col: '110,105,95' }); break; }
        if (b.enemy) {
          const p = this.player, D = this.decoy;
          if (D && (b.x - D.x) ** 2 + (b.y - D.y) ** 2 < (D.r + 1.5) ** 2 && b.z >= D.z - 1 && b.z <= D.z + 24) { alive = false; this.hurtTarget(D, b.dmg, 0, 0, 0); break; }
          if (!p.dead && (b.x - p.x) ** 2 + (b.y - p.y) ** 2 < (p.r + 1.5) ** 2 && b.z >= p.z - 1 && b.z <= p.z + (p.height || PLAYER.height)) {
            const l = Math.hypot(b.vx, b.vy) || 1, r = this.hurtPlayer(b.dmg, b.vx / l, b.vy / l, b.kb || 150, 'bullet', b);
            if (r !== 'immune' && r !== 'graze') alive = false;
            if (!alive) break;
          }
        } else {
          for (const e of this.enemies) {
            if (e.dead || e.state === 'drop' || b.hitSet?.has(e)) continue;
            if ((b.x - e.x) ** 2 + (b.y - e.y) ** 2 < (e.r + 2) ** 2 && b.z >= e.z - 2 && b.z <= e.z + e.def.height + 2) {
              const l = Math.hypot(b.vx, b.vy) || 1, dx = b.vx / l, dy = b.vy / l;
              if (b.missile) { alive = false; this.missileBoom(b, e); break; }
              let dmg = b.dmg;
              if (b.falloff) { const [f0, f1, fm] = b.falloff, t = Math.hypot(b.x - b.ox, b.y - b.oy); if (t > f0) dmg *= 1 - (1 - fm) * Math.min(1, (t - f0) / (f1 - f0)); }
              this.sparks(b.x, b.y, b.z, b.pellet ? 3 : 5, Math.atan2(-dy, -dx), 200, 120);
              this.damageEnemy(e, dmg, dx, dy, b.kb ?? 90, { hand: b.hand, crit: b.crit, burn: b.burn, shot: b.shot, kbCap: b.kbCap });
              if (b.pierce > 0) { b.pierce--; (b.hitSet ||= new Set()).add(e); } else { alive = false; break; }
            }
          }
          if (alive) for (const c of this.chests) {
            if (c.state !== 'idle' || c.opened) continue;
            if (Math.abs(b.x - c.x) < c.r + 1 && Math.abs(b.y - c.y) < c.r + 1 && b.z <= c.h + 1) {
              alive = false; if (b.missile) { this.missileBoom(b); break; }
              this.sparks(b.x, b.y, b.z, 5, Math.atan2(-b.vy, -b.vx), 170, 120); this.damageChest(c, b.dmg); break;
            }
          }
        }
      }
      b.life -= bdt;
      if (alive && b.life <= 0 && b.missile) this.missileBoom(b);
      if (alive && b.life > 0) out.push(b);
    }
    this.bullets = out;
  }
  /** 抛物线追踪：水平按 turnRate 转向、速度 speedMin→speed；z = 起点→目标插值 + 抛物线顶点 apex（可越 64 高柱） */
  steerMissile(b, dt) {
    if (b.target && (b.target.dead || b.target.removed)) { b.tx = b.target.x; b.ty = b.target.y; b.target = null; }
    const tx = b.target ? b.target.x : b.tx, ty = b.target ? b.target.y : b.ty, tz = b.target ? b.target.z + b.target.def.height * 0.5 : 2;
    const cur = Math.atan2(b.vy, b.vx), want = Math.atan2(ty - b.y, tx - b.x);
    let d = want - cur; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
    const hs = Math.min(b.speed, Math.hypot(b.vx, b.vy) + b.speed * 1.6 * dt), na = cur + Math.max(-b.turn * dt, Math.min(b.turn * dt, d));
    b.vx = Math.cos(na) * hs; b.vy = Math.sin(na) * hs;
    const rem = Math.hypot(tx - b.x, ty - b.y);
    b.trav += hs * dt; const tot = b.trav + rem, t = Math.min(1, b.trav / Math.max(1, tot));
    const peak = Math.max(b.apex ?? 0, Math.max(b.z0, tz) + 6);
    const zWant = b.z0 + (tz - b.z0) * t + 4 * (peak - Math.max(b.z0, tz)) * t * (1 - t) * (tot > 90 ? 1 : 0.3);
    b.vz = (zWant - b.z) / Math.max(dt, 1e-3) * 0.5;
    if (Math.random() < 0.8) this.p({ type: 'smoke', x: b.x, y: b.y, z: b.z, vz: 6, size: b.micro ? 3 : 4, life: b.micro ? 0.3 : 0.45, drag: 2, col: '200,198,190', alpha: 0.4 });
    if (!b.target && rem < 8) b.life = 0;
  }
  missileBoom(b, direct = null) {
    b.life = 0;
    const R = b.radius || 20;
    this.p({ type: 'ring', x: b.x, y: b.y, z: Math.max(0.5, b.z - 4), r0: 3, r1: R * 1.4, life: 0.25, col: '255,170,80' });
    for (let i = 0; i < 8; i++) { const a = rand(0, TAU), s = rand(10, 60); this.p({ type: 'fire', x: b.x, y: b.y, z: b.z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(10, 60), size: rand(4, 8), life: rand(0.2, 0.4), g: -40, drag: 3 }); }
    this.sparks(b.x, b.y, b.z, 6, null, 200, 140);
    if (direct) this.damageEnemy(direct, b.dmg, b.vx / (Math.hypot(b.vx, b.vy) || 1), b.vy / (Math.hypot(b.vx, b.vy) || 1), b.kb, { hand: b.hand, burn: b.burn });
    for (const e of this.enemies) {
      if (e.dead || e.state === 'drop' || e === direct) continue;
      const d = Math.hypot(e.x - b.x, e.y - b.y);
      if (d < R + e.r && Math.abs(e.z + e.def.height * 0.5 - b.z) < R + 10) this.damageEnemy(e, b.splashDmg ?? b.dmg * 0.4, (e.x - b.x) / (d || 1), (e.y - b.y) / (d || 1), 140, { hand: b.hand, slam: true });
    }
    for (const c of this.chests) if (c.state === 'idle' && Math.hypot(c.x - b.x, c.y - b.y) < R + c.r) this.damageChest(c, b.splashDmg ?? 10);
    this.sfx.boom?.(); this.cam.shake(0.08); this.tel('missileBooms');
  }
  updateParticles(dt) {
    const out = [];
    for (const p of this.particles) {
      p.t += dt; if (p.t >= p.life) continue;
      if (p.type === 'ring' || p.type === 'ringsprite') { out.push(p); continue; }
      if (p.drag) { const k = Math.exp(-dt * p.drag); p.vx *= k; p.vy *= k; p.vz *= k; }
      p.vz -= (p.g || 0) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.spin !== undefined) p.spin += (p.vs || 0) * dt;
      if (p.bounce) {
        const s = this.world.surfaceAt(p.x, p.y, p.z + 1);
        if (p.z <= s) {
          p.z = s;
          if (Math.abs(p.vz) > 30) { p.vz = -p.vz * p.bounce; p.vx *= 0.6; p.vy *= 0.6; p.vs = (p.vs || 0) * 0.6; if (p.clink && Math.random() < 0.35) this.sfx.clank(); }
          else { p.vz = 0; p.vx *= 0.8; p.vy *= 0.8; p.vs = (p.vs || 0) * 0.8; }
        }
      } else if (p.z < 0) p.z = 0;
      out.push(p);
    }
    this.particles = out;
  }

  // 调试 / 自动化测试用：在玩家前方摆出三种敌人与掩体前后关系
  showcase() {
    this.spawnQueue = []; this.enemies = []; this.bullets = [];
    this.wave = Math.max(1, this.wave); this.waveBreak = 99;
    const p = this.player;
    const spots = [['ripper', -70, -100], ['bastion', 40, -160], ['ripper', -20, -70], ['heavy', 110, -80]];
    for (const [t, ox, oy] of spots) {
      let [x, y] = [p.x + ox, p.y + oy];
      const e = this.spawnEnemy(t, [x, y]); e.state = 'live'; e.z = e.def.hoverZ || 0; e.vz = 0; e.cd = 99; e.frozen = true;
      e.def = { ...e.def, speed: 0 };
    }
    this.spawnMarks = [];
  }
}
Object.assign(Game.prototype, LoadoutMixin, WeaponMixin, LootMixin);
export { Rng };
