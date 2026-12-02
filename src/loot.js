// v0.2 · 补给空投宝箱 + 零件掉落 + 对比 + 一键换装（规则 = docs/parts_catalog.json crate / dropRules，spec §5）
import { WORLD } from './config.js';
import { catalog, rollDrop, isWeapon, weaponDps, tierOf } from './parts.js';
import { hexRgb } from './assets.js';

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
let chestId = 0;
const RARE_PLUS = (r) => catalog.tierList.indexOf(r) >= 1;

export const LootMixin = {
  resetLoot() {
    const C = catalog.data.crate;
    this.chests = []; this.loot = []; this.nearLoot = null; this.nearChest = null; this.lootPick = 0; this.chestSelect = null;
    this.chestTimer = this.crateFirstAt ?? C.firstSpawnAt; this.swapCd = 0; this.chestsSpawned = 0; this.chestsOpened = 0; this.swaps = 0; this.pity = 0; this.waveCrateGiven = 0;
    this.hud?.hideChestPick?.();
  },
  /** 落点：距玩家 120–520u，距场地边 ≥ 64，离 h>16 障碍 ≥ 28，不与其他宝箱重叠 */
  findChestSpot() {
    const p = this.player, C = catalog.data.crate, [d0, d1] = C.spawnDistance, m = C.fieldMargin, cl = C.clearance;
    for (let k = 0; k < 120; k++) {
      const a = rand(0, TAU), d = rand(d0, Math.min(d1, 260 + k * 3)), x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
      if (x < m || y < m || x > WORLD.w - m || y > WORLD.h - m) continue;
      let ok = true;
      for (const o of this.world.near(x, y, cl + 20)) { const pad = o.h > 16 ? cl : 12; if (x + pad > o.x && x - pad < o.x + o.w && y + pad > o.y && y - pad < o.y + o.d) ok = false; }
      for (const c of this.chests) if (Math.hypot(c.x - x, c.y - y) < 60) ok = false;
      if (ok) return [x, y];
    }
    return [p.x + 120, p.y];
  },
  spawnChest(at = null) {
    const C = catalog.data.crate, [x, y] = at || this.findChestSpot();
    const c = { id: ++chestId, x, y, z: C.dropFromZ, r: 9, h: 13, hp: C.hp, maxHp: C.hp, state: 'incoming', t: 0, T: C.warningTime, ang: rand(-0.4, 0.4), flash: 0, dwell: 0 };
    this.chests.push(c); this.chestsSpawned++;
    this.sfx.chestIncoming?.(); this.hud?.toast?.('补给空投来袭', '#FFC24A');
    return c;
  },
  unopened() { return this.chests.filter((c) => !c.opened).length; },
  updateChests(dt) {
    const C = catalog.data.crate, p = this.player;
    if (!p.dead && this.wave > 0) {
      this.chestTimer -= dt;
      if (this.chestTimer <= 0) { if (this.unopened() < C.maxUnopened) this.spawnChest(); this.chestTimer = rand(C.interval[0], C.interval[1]); }
    }
    this.nearChest = null; let nd = C.openRadius + 14;
    for (const c of this.chests) {
      c.t += dt; c.flash = Math.max(0, c.flash - dt);
      if (c.state === 'incoming') { // 2.5s 预警圈 → 从 z320 坠落（最后 0.45s）
        const fall = 0.45, k = Math.max(0, (c.t - (c.T - fall)) / fall); c.z = C.dropFromZ * (1 - k * k);
        if (k > 0 && Math.random() < 0.8) this.p({ type: 'flame', cols: ['#FFF4CF', '#FFD24A', '#FF8A1F'], x: c.x + rand(-3, 3), y: c.y + rand(-3, 3), z: c.z + 14, vx: rand(-15, 15), vy: rand(-15, 15), vz: rand(40, 90), size: rand(3, 6), life: rand(0.15, 0.3) });
        if (c.t >= c.T) this.landChest(c);
        continue;
      }
      if (c.opened) { c.openT = (c.openT || 0) + dt; continue; }
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      // 靠近 26u 停留 0.8s 开启（离开按 2× 速度衰减）
      if (!p.dead && d < C.openRadius + p.r && Math.abs(p.z - c.z) < 20) { c.dwell += dt; if (c.dwell >= C.openDwell) { this.openChest(c, 'dwell'); continue; } }
      else c.dwell = Math.max(0, c.dwell - dt * 2);
      if (d < nd) { nd = d; this.nearChest = c; }
    }
    this.chests = this.chests.filter((c) => !c.opened || c.openT < 6);
  },
  landChest(c) {
    const L = catalog.data.crate.landingImpact;
    c.state = 'idle'; c.z = 0; c.t = 0;
    this.cam.shake(0.25); this.sfx.chestLand?.();
    this.p({ type: 'ring', x: c.x, y: c.y, z: 0.5, r0: 6, r1: 40, life: 0.45, col: '255,194,74' });
    this.p({ type: 'ring', x: c.x, y: c.y, z: 0.5, r0: 4, r1: 26, life: 0.3, col: '255,255,255' });
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; this.p({ type: 'smoke', x: c.x + Math.cos(a) * 6, y: c.y + Math.sin(a) * 6, z: 1, vx: Math.cos(a) * rand(80, 140), vy: Math.sin(a) * rand(80, 140), vz: rand(5, 30), size: rand(6, 11), life: rand(0.5, 0.9), drag: 3.5, col: '140,132,118', alpha: 0.55 }); }
    this.renderer?.scorch(c.x, c.y, 18, 0.35);
    for (const e of this.enemies) { const d = Math.hypot(e.x - c.x, e.y - c.y); if (!e.dead && e.state !== 'drop' && d < L.radius + e.r) this.damageEnemy(e, L.enemyDmg, (e.x - c.x) / (d || 1), (e.y - c.y) / (d || 1), L.enemyKnockback, { slam: true }); }
  },
  damageChest(c, dmg) {
    if (c.state !== 'idle' || c.opened) return;
    c.hp -= dmg; c.flash = 0.05; this.sfx.clank();
    if (c.hp <= 0) this.openChest(c, 'shot');
  },
  openChest(c, how = 'f') {
    if (c.opened || c.state !== 'idle') return;
    c.opened = true; c.openT = 0; this.chestsOpened++; this.lastChestOpen = { how, t: this.time };
    const D = catalog.data.dropRules, w = this.wave || 1;
    const two = Math.random() < (w <= 3 ? D.partsPerCrate.two['wave1-3'] : D.partsPerCrate.two['wave4+']);
    const n = this.forcedDrops?.length ? Math.min(2, this.forcedDrops.length) : two ? 2 : 1;
    this.sfx.chestOpen?.(); this.cam.shake(0.3); this.freeze(0.04);
    this.p({ type: 'ring', x: c.x, y: c.y, z: 0.5, r0: 4, r1: 46, life: 0.4, col: '255,194,74' });
    this.sparks(c.x, c.y, 8, 22, null, 240, 240);
    let rarePlus = false;
    const parts = [];
    for (let i = 0; i < n; i++) {
      const pity = !rarePlus && i === n - 1 && this.pity >= D.pity.cratesWithoutRarePlus;
      const part = this.forcedDrops?.shift() || rollDrop(w, { equip: this.player.equip, minRarity: pity ? D.pity.guarantee : null });
      if (RARE_PLUS(part.rarity)) rarePlus = true;
      parts.push(part);
    }
    this.pity = rarePlus ? 0 : this.pity + 1;
    this.beginChestSelect(c, parts);
  },
  /** 开箱选择：弹出零件面板并冻结战斗，选完 / 丢弃 / 关闭后恢复 */
  beginChestSelect(c, parts) {
    if (!parts?.length) return;
    if (this.chestSelect) { this.chestSelect.items.push(...parts); this.hud?.refreshChestPick?.(this); return; }
    this.chestSelect = { chestId: c?.id, x: c?.x ?? this.player.x, y: c?.y ?? this.player.y, items: parts.slice(), pick: 0 };
    this.hitstop = 0;
    if (this.cam) { this.cam.trauma = 0; this.cam.shakeX = this.cam.shakeY = this.cam.shVX = this.cam.shVY = 0; }
    this.input.clearGameplay?.();
    this.hud?.showChestPick?.(this);
  },
  cycleChestPick(d = 1) {
    const S = this.chestSelect; if (!S?.items.length) return;
    S.pick = (S.pick + d + S.items.length) % S.items.length;
    this.hud?.refreshChestPick?.(this);
  },
  chestPickPart() { return this.chestSelect?.items[this.chestSelect.pick] || null; },
  updateChestSelect() {
    const S = this.chestSelect, inp = this.input; if (!S) return;
    const wh = inp.takeWheel(); if (wh) this.cycleChestPick(wh);
    if (inp.take('tab') || inp.take('arrowright') || inp.take('arrowdown')) this.cycleChestPick(1);
    if (inp.take('arrowleft') || inp.take('arrowup')) this.cycleChestPick(-1);
    const part = this.chestPickPart();
    if ((inp.take('f') || inp.take('enter')) && part) this.chooseChestPart(isWeapon(part) ? 'right_arm' : part.slot);
    if (inp.take('g') && part && isWeapon(part)) this.chooseChestPart('left_arm');
    if (inp.take('q') || inp.take('delete')) this.discardChestPart();
    if (inp.take('escape') || inp.take('backspace')) this.closeChestSelect();
  },
  chooseChestPart(hand = 'right_arm') {
    const S = this.chestSelect, part = this.chestPickPart();
    if (!S || !part || this.player.dead) return false;
    const ok = this.equipPart(part, hand, { ignoreSwapCd: true });
    if (!ok) return false;
    S.items.splice(S.pick, 1);
    if (S.pick >= S.items.length) S.pick = Math.max(0, S.items.length - 1);
    if (!S.items.length) this.closeChestSelect();
    else this.hud?.refreshChestPick?.(this);
    return true;
  },
  discardChestPart() {
    const S = this.chestSelect, part = this.chestPickPart();
    if (!S || !part) return false;
    this.ejectChestPart(part, S);
    S.items.splice(S.pick, 1);
    if (S.pick >= S.items.length) S.pick = Math.max(0, S.items.length - 1);
    if (!S.items.length) this.closeChestSelect();
    else this.hud?.refreshChestPick?.(this);
    return true;
  },
  ejectChestPart(part, S) {
    const i = S.items.indexOf(part), n = Math.max(1, S.items.length);
    const a = Math.atan2(this.player.y - S.y, this.player.x - S.x) + (i - (n - 1) / 2) * 1.0 + rand(-0.3, 0.3);
    this.dropPart(part, S.x, S.y, 10, a, rand(45, 70));
  },
  closeChestSelect() {
    const S = this.chestSelect; if (!S) return;
    for (const part of S.items) this.ejectChestPart(part, S);
    this.chestSelect = null;
    this._resumeClock = true;
    this.input.clearGameplay?.();
    this.hud?.hideChestPick?.();
  },
  /** 地面零件：抛物线弹跳落地 → 悬浮自转 + 品质光柱/地环（寿命 45s，最后 5s 闪烁） */
  dropPart(part, x, y, z = 6, ang = Math.random() * TAU, sp = 60, vz = 220, removed = false) {
    const G = catalog.data.crate.groundDrops;
    const l = { part, x, y, z, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, vz, r: 5, t: 0, rest: false, spin: Math.random() * TAU, bounces: 0, removed, life: removed ? G.swappedOutLife : G.life, protect: removed ? G.swappedOutProtect : 0 };
    this.loot.push(l);
    // 上限 6：超出时移除最旧的非保护零件
    while (this.loot.length > G.maxOnGround) { const i = this.loot.findIndex((o) => o !== l && o.t > o.protect); if (i < 0) break; this.loot.splice(i, 1); }
    if (!removed && tierOf(part).id === 'legendary') this.hud?.flash?.('#FFB020');
    return l;
  },
  updateLoot(dt) {
    const G = catalog.data.crate.groundDrops, p = this.player;
    this.swapCd = Math.max(0, this.swapCd - dt);
    for (const l of this.loot) {
      l.t += dt; l.spin += dt * 0.8;
      if (!l.rest) {
        l.vz -= WORLD.gravity * dt; l.x += l.vx * dt; l.y += l.vy * dt; l.z += l.vz * dt;
        this.world.collide(l);
        const s = this.world.surfaceAt(l.x, l.y, l.z + 1, l.r);
        if (l.z <= s) {
          l.z = s;
          if (l.vz < -60) { l.vz = -l.vz * 0.42; l.vx *= 0.6; l.vy *= 0.6; l.bounces++; this.sfx.clank(); this.p({ type: 'ring', x: l.x, y: l.y, z: s + 0.5, r0: 2, r1: 14, life: 0.25, col: hexRgb(tierOf(l.part).color) }); }
          else { l.vz = 0; l.vx *= 0.7; l.vy *= 0.7; if (Math.hypot(l.vx, l.vy) < 4) { l.rest = true; l.vx = l.vy = 0; l.baseZ = s; } }
        }
        l.x = Math.max(20, Math.min(WORLD.w - 20, l.x)); l.y = Math.max(20, Math.min(WORLD.h - 20, l.y));
      }
    }
    this.loot = this.loot.filter((l) => l.t < l.life);
    // 30u 内的可拾取零件（滚轮/再次靠近切换），对比浮卡
    const near = p.dead ? [] : this.loot.filter((l) => l.t > 0.35 && Math.hypot(l.x - p.x, l.y - p.y) < G.pickupRadius && Math.abs(l.z - p.z) < 30)
      .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
    this.nearList = near;
    this.nearLoot = near.length ? near[this.lootPick % near.length] : null;
    if (!near.length) this.lootPick = 0;
  },
  cycleLootTarget(d = 1) { if (this.nearList?.length > 1) this.lootPick = (this.lootPick + d + this.nearList.length) % this.nearList.length; },
  /** 武器装哪只手：F = 右手 / G = 左手；触屏推荐较弱的一只 */
  weakerHand() { const E = this.player.equip; return weaponDps(E.left_arm) <= weaponDps(E.right_arm) ? 'left_arm' : 'right_arm'; },
  /** 把零件装到对应槽（武器按 hand）；旧件以“已拆下”弹到身后。ignoreSwapCd 用于开箱面板一次选多件。 */
  equipPart(part, hand = 'right_arm', { ignoreSwapCd = false } = {}) {
    if (!part || this.player.dead || (!ignoreSwapCd && this.swapCd > 0)) return false;
    const p = this.player, slot = isWeapon(part) ? hand : part.slot, old = p.equip[slot];
    p.equip[slot] = part;
    if (old) { const back = p.aim + Math.PI + rand(-0.5, 0.5); this.dropPart(old, p.x, p.y, p.z + 8, back, 50, 150, true); }
    this.applyLoadout('swap');
    p.partFlash[slot] = 0.35; p.flash = 0.033; p.flashWhite = 0.033;
    const col = tierOf(part).color;
    this.p({ type: 'ring', x: p.x, y: p.y, z: p.z + 0.5, r0: 4, r1: 40, life: 0.45, col: hexRgb(col) });
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; this.p({ type: 'spark', x: p.x + Math.cos(a) * 8, y: p.y + Math.sin(a) * 8, z: p.z + rand(4, 28), vx: Math.cos(a) * 60, vy: Math.sin(a) * 60, vz: rand(60, 140), life: 0.45, g: 160 }); }
    this.p({ type: 'text', text: `${part.name}`, x: p.x, y: p.y, z: p.z + 44, vz: 26, life: 1.0, col: hexRgb(col) });
    this.sfx.equip?.(); this.swapCd = catalog.data.crate.groundDrops.swapCooldown; this.swaps++;
    this.hud?.bounceSlot?.(slot);
    this.lastSwap = { slot, id: part.id, rarity: part.rarity, old: old?.id, t: this.time };
    return true;
  },
  swapLoot(l = this.nearLoot, hand = 'right_arm') {
    if (!l || this.swapCd > 0 || this.player.dead) return false;
    const ok = this.equipPart(l.part, hand);
    if (!ok) return false;
    this.loot = this.loot.filter((x) => x !== l);
    this.nearLoot = null;
    return true;
  },
  /** F：换装（武器 → 右手）/ 近处宝箱直接开启；G：武器 → 左手 */
  interact(hand = 'right_arm') {
    if (this.nearLoot) return this.swapLoot(this.nearLoot, hand);
    if (this.nearChest && this.nearChest.state === 'idle' && !this.nearChest.opened && Math.hypot(this.nearChest.x - this.player.x, this.nearChest.y - this.player.y) < catalog.data.crate.openRadius + 12) { this.openChest(this.nearChest, 'key'); return true; }
    return false;
  },
  /** 精英击毁：25% 掉 1 个（至少稀有） */
  eliteDrop(e) {
    const R = catalog.data.dropRules.eliteDrop;
    if (e.type !== R.enemy || Math.random() >= R.chance) return;
    this.dropPart(rollDrop(this.wave || 1, { minRarity: R.minRarity, equip: this.player.equip }), e.x, e.y, 10); this.tel('eliteDrops');
  },
};
