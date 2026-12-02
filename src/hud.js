// v0.2 DOM HUD：半透明分段条（canvas）· 6 槽位（品质描边 / 冷却扇区 / 热量条 / 键位角标 / 悬浮提示）· 对比浮卡 · 触屏按钮布局（JS 计算，竖横屏无重叠）
import { VIEWS } from './config.js';
import { catalog, SLOTS, SLOT_INFO, tierOf, isWeapon, partKind, partStats, compareParts, FIRE_MODE_NAME } from './parts.js';
import { partArt, assets, tintIcon } from './assets.js';
const $ = (id) => document.getElementById(id);
const PACK_UI = { jet: ['JET', '喷射', '#FFC24A'], dash: ['DASH', '冲刺', '#5FD4FF'], auto_weapon: ['POD', '齐射', '#C04BFF'] };
const SKILL_UI = { weakpoint_scan: ['SCAN', '扫描'], emp_burst: ['EMP', '瘫痪'], holo_decoy: ['DECOY', '诱饵'], salvo_paint: ['SALVO', '齐射'], time_dilation: ['CHRONO', '减速'] };
const iconCache = new Map();
/** 部件美术 → 小图标：逐层向上偏移叠成 3/4 俯视，再按非透明包围盒裁切缩放 */
function partIcon(st, mirror) {
  const key = (st.artId || st.source) + (mirror ? ':m' : '');
  if (iconCache.has(key)) return iconCache.get(key);
  const W = st.w, H = st.h, n = st.count, c = document.createElement('canvas'); c.width = W; c.height = H + Math.ceil(n * 0.5);
  const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
  for (let i = 0; i < n; i++) { x.save(); if (mirror) { x.translate(0, H); x.scale(1, -1); } x.drawImage(st.canvas, i * W, 0, W, H, 0, mirror ? -(n - i) * 0.5 + n * 0.5 : n * 0.5 - i * 0.5, W, H); x.restore(); }
  const d = x.getImageData(0, 0, c.width, c.height).data; let x0 = W, y0 = c.height, x1 = 0, y1 = 0;
  for (let yy = 0; yy < c.height; yy++) for (let xx = 0; xx < W; xx++) if (d[(yy * W + xx) * 4 + 3] > 10) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
  const out = document.createElement('canvas'); out.width = out.height = 32;
  const o = out.getContext('2d'); o.imageSmoothingEnabled = false;
  if (x1 >= x0) { const bw = x1 - x0 + 1, bh = y1 - y0 + 1, k = Math.min(30 / bw, 30 / bh); o.drawImage(c, x0, y0, bw, bh, 16 - bw * k / 2, 16 - bh * k / 2, bw * k, bh * k); }
  iconCache.set(key, out); return out;
}

export class Hud {
  constructor({ sfx, input }) {
    this.sfx = sfx; this.input = input; this.game = null; this.cache = {}; this.ghost = 0; this.ghostHold = 0; this.lastHp = 0; this.slotVer = -1; this.cmpKey = '';
    this.viewBtns = VIEWS.map((v, i) => {
      const b = document.createElement('button'); b.className = 'viewbtn'; b.innerHTML = `${i + 1}<span class="vn"> ${v.name.split(' ')[0]}</span>`; b.title = v.name;
      b.addEventListener('click', (e) => { e.stopPropagation(); this.game?.cam.setView(i); b.blur(); });
      $('views').appendChild(b); return b;
    });
    $('btnCycle').addEventListener('click', () => { this.game?.cam.cycle(); $('btnCycle').blur(); });
    $('btnMute').addEventListener('click', () => { this.toggleMute(); $('btnMute').blur(); });
    $('btnTouch').addEventListener('click', () => { this.setTouch(!input.touchMode); $('btnTouch').blur(); });
    $('btnRestart').addEventListener('click', () => this.game?.reset());
    $('btnSkin').addEventListener('click', () => { this.game?.cycleSkin(); $('btnSkin').blur(); });
    $('btnLink2').addEventListener('click', () => { this.input.pressed.add('l'); $('btnLink2').blur(); });
    $('btnRotL2').addEventListener('click', () => this.input.pressed.add('z'));
    $('btnRotR2').addEventListener('click', () => this.input.pressed.add('x'));
    $('btnHelp').addEventListener('click', () => { $('help').classList.toggle('hidden'); $('btnHelp').blur(); });
    this.bindChestPick();
    this.slotEls = Object.fromEntries([...document.querySelectorAll('#slots .slot')].map((el) => [el.dataset.slot, el]));
    for (const [slot, el] of Object.entries(this.slotEls)) {
      el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') this.showTip(slot, el); });
      el.addEventListener('pointerleave', () => this.hideTip());
      el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') { e.stopPropagation(); this.tipSlot === slot ? this.hideTip() : this.showTip(slot, el); } });
    }
    this.bars = $('bars'); this.bctx = this.bars.getContext('2d');
    try { if (localStorage.getItem('mecha.muted') === '1') this.toggleMute(true); } catch (e) { /* ignore */ }
    addEventListener('resize', () => this.layout()); this.layout();
  }
  setTouch(on) { this.input.touchMode = on; document.body.classList.toggle('touch', on); $('btnTouch').classList.toggle('on', on); this.layout(); }
  toggleMute(force) {
    const m = force ?? !this.sfx.muted; this.sfx.setMuted(m);
    $('btnMute').textContent = m ? '🔇' : '🔊'; $('btnMute').classList.toggle('on', m);
    try { localStorage.setItem('mecha.muted', m ? '1' : '0'); } catch (e) { /* ignore */ }
  }
  set(id, v, prop = 'textContent') {
    if (this.cache[id + prop] === v) return;
    this.cache[id + prop] = v;
    const el = $(id); if (!el) return;
    if (prop.startsWith('style.')) el.style[prop.slice(6)] = v; else if (prop.startsWith('--')) el.style.setProperty(prop, v); else el[prop] = v;
  }
  /** 触屏按钮：按屏幕尺寸计算位置（竖屏 / 横屏），保证互不重叠、避开左摇杆 */
  layout() {
    const W = innerWidth, H = innerHeight, portrait = H > W, E = 16, S = Math.round(Math.max(104, Math.min(160, 0.31 * Math.min(W, H))));
    document.documentElement.style.setProperty('--stick', S + 'px');
    const put = (id, cx, cy, size) => { const el = $(id); if (!el) return; el.style.width = el.style.height = size + 'px'; el.style.left = Math.round(cx - size / 2) + 'px'; el.style.top = Math.round(cy - size / 2) + 'px'; };
    const rcx = W - E - S / 2, rcy = H - E - S / 2, top = H - E - S, G = 14;
    let L;
    if (portrait) {
      const midX = W / 2;
      L = { btnJump: [midX, H - E - 6 - 36, 72], btnSlam: [midX, H - E - 6 - 72 - G - 24, 48],
        btnPack: [W - E - 28, top - G - 28, 56], btnSkill: [W - E - 56 - G - 28, top - G - 28, 56],
        btnRArm: [W - E - 24, top - G - 56 - G - 24, 48], btnLArm: [W - E - 48 - G - 24, top - G - 56 - G - 24, 48] };
      const sy = L.btnSlam[1] - 24 - G - 30, sx = Math.max(E + 70, Math.min(W / 2 - 45, E + S / 2 + 14));
      L.btnSwapL = [sx - 38, sy, 60]; L.btnSwapR = [sx + 38, sy, 60]; L.btnSwap = [sx, sy, 72];
      // 对比卡：底边贴在换装按钮上方 10px，向上生长；宽度不越过右侧手臂按钮
      const hudB = ($('hud')?.getBoundingClientRect().bottom || 120) + 8, bottom = sy - 36 - 10;
      this.cmpRect = { left: E, bottom: H - bottom, width: Math.min(250, (L.btnLArm[0] - 24 - 10) - E), maxH: bottom - hudB };
    } else {
      L = { btnJump: [W - E - S - G - 36, H - E - 6 - 36, 72], btnSlam: [W - E - S - G - 36, H - E - 6 - 72 - G - 24, 48],
        btnPack: [W - E - 28, top - G - 28, 56], btnSkill: [W - E - 56 - G - 28, top - G - 28, 56],
        btnRArm: [W - E - 24, top - G - 56 - G - 24, 48], btnLArm: [W - E - 48 - G - 24, top - G - 56 - G - 24, 48] };
      const sx = W * 0.56, sy = H * 0.78 - 30;
      L.btnSwapL = [sx - 38, sy, 60]; L.btnSwapR = [sx + 38, sy, 60]; L.btnSwap = [sx, sy, 72];
      const right = Math.min(L.btnSlam[0] - 24, L.btnLArm[0] - 24) - 12, width = Math.min(250, right - (E + S + 24)), bottom = sy - 36 - 10;
      const topB = ($('topbar')?.getBoundingClientRect().bottom || 40) + 8;
      this.cmpRect = { left: Math.round(right - width), bottom: H - bottom, width, maxH: bottom - topB };
    }
    for (const [id, [x, y, s]] of Object.entries(L)) put(id, x, y, s);
    this.touchLayout = L; void rcx; void rcy;
    this.placeCompare();
  }
  placeCompare() {
    const el = $('compare'); if (!el) return;
    if (this.input.touchMode && this.cmpRect) { const r = this.cmpRect; Object.assign(el.style, { left: r.left + 'px', top: '', bottom: Math.round(r.bottom) + 'px', width: Math.round(r.width) + 'px', right: '', maxHeight: Math.max(80, Math.round(r.maxH)) + 'px' }); el.classList.add('compact'); }
    else { Object.assign(el.style, { left: `calc(50% + 56px)`, top: '', bottom: '96px', width: '272px', right: '', maxHeight: '' }); el.classList.remove('compact'); }
  }
  // ---------------- 分段条（canvas） ----------------
  drawBars(g, dt) {
    const p = g.player, c = this.bctx, cv = this.bars;
    const cssW = cv.clientWidth || 180, cssH = cv.clientHeight || 40, dpr = Math.min(3, devicePixelRatio || 1);
    if (cv.width !== Math.round(cssW * dpr) || cv.height !== Math.round(cssH * dpr)) { cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, cssW, cssH);
    // 白色残影：受伤后停 0.18s，再以 max(60/s, 差值×4/s) 追上
    if (p.hp >= this.ghost) { this.ghost = p.hp; this.ghostHold = 0; }
    else if (p.hp < this.lastHp) this.ghostHold = 0.18;
    else if ((this.ghostHold -= dt) <= 0) this.ghost = Math.max(p.hp, this.ghost - Math.max(60, (this.ghost - p.hp) * 4) * dt);
    this.lastHp = p.hp;
    const LW = 30, x0 = LW, BW = cssW - LW - 30;
    const seg = (y, h, max, per, fill, val, ghost, thick5, marks) => {
      const n = Math.max(1, Math.ceil(max / per)), gap = n > 12 ? 1 : 2, sw = (BW - gap * (n - 1)) / n;
      for (let i = 0; i < n; i++) {
        const sx = x0 + i * (sw + gap), lo = i * per, hi = Math.min(max, lo + per), w = sw * (hi - lo) / per;
        c.fillStyle = 'rgba(0,0,0,0.38)'; c.fillRect(sx, y, w, h);
        if (ghost !== null && ghost > lo) { c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillRect(sx, y, w * Math.min(1, (ghost - lo) / (hi - lo)), h); }
        if (val > lo) { c.fillStyle = fill; c.fillRect(sx, y, w * Math.min(1, (val - lo) / (hi - lo)), h); }
        if (thick5 && i % 5 === 4 && i < n - 1) { c.fillStyle = 'rgba(230,240,255,0.55)'; c.fillRect(sx + sw, y - 1, gap, h + 2); }
      }
      for (const m of marks || []) { const mx = x0 + (m / max) * BW; c.fillStyle = 'rgba(255,255,255,0.8)'; c.fillRect(Math.round(mx), y - 1, 1, h + 2); }
    };
    const txt = (s, x, y, col, align = 'left') => { c.font = '700 9px ui-monospace,monospace'; c.textAlign = align; c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillText(s, x + 1, y + 1); c.fillStyle = col; c.fillText(s, x, y); };
    let y = 2;
    if (p.maxShield > 0) { seg(y, 4, p.maxShield, 20, 'rgba(111,230,255,0.75)', p.shield, null, false); txt('SH', 2, y + 5, '#8EEBFF'); txt(String(Math.ceil(p.shield)), cssW - 2, y + 5, '#8EEBFF', 'right'); }
    y = 9;
    const low = p.hp < p.maxHp * 0.3, pulse = low ? 0.55 + 0.45 * Math.abs(Math.sin(g.time * Math.PI * 2)) : 1;
    seg(y, 9, p.maxHp, 20, low ? `rgba(255,90,74,${pulse})` : '#5BE08A', Math.max(0, p.hp), this.ghost, true);
    txt('HP', 2, y + 8, low ? '#FF5A4A' : '#BDF5CF'); txt(String(Math.ceil(Math.max(0, p.hp))), cssW - 2, y + 8, low ? '#FF5A4A' : '#E8EEF5', 'right');
    y = 23;
    const pt = p.st?.packType, [tag, , col] = PACK_UI[pt] || PACK_UI.jet, lowE = p.energy < (p.st?.jumpCost ?? 22);
    seg(y, 6, p.energyMax, 10, col, p.energy, null, false, pt === 'jet' ? [22, 30] : [p.st?.jumpCost ?? 22]);
    txt(tag, 2, y + 6, col); txt(lowE ? 'LOW' : String(Math.round(p.energy)), cssW - 2, y + 6, lowE ? '#FF5A4A' : '#E8EEF5', 'right');
    if (p.st?.passive === 'furnace') { const k = p.overloadT > 0 ? p.overloadT / 5 : (p.overload || 0) / 100; c.fillStyle = 'rgba(0,0,0,0.38)'; c.fillRect(x0, 33, BW, 3); c.fillStyle = p.overloadT > 0 ? '#FF8A1F' : '#C98A3A'; c.fillRect(x0, 33, BW * k, 3); txt(p.overloadT > 0 ? 'OVL!' : 'OVL', 2, 37, '#FFB060'); }
  }
  // ---------------- 6 槽位 ----------------
  refreshSlots(g) {
    const p = g.player;
    for (const s of SLOTS) {
      const el = this.slotEls[s], part = p.equip[s], T = tierOf(part), P = p.parts[s];
      el.style.setProperty('--rc', T.color);
      el.title = '';
      const cv = el.querySelector('.ic'), x = cv.getContext('2d'); x.clearRect(0, 0, 32, 32);
      // 真实 HUD 图标（hud/icons/*.png 白剪影 → 品质色着色）；无图标时回退为部件美术缩略图
      const I = assets.hud?.icons || {}, ik = isWeapon(part) ? 'weapon_' + part.id.replace(/^arm_/, '') : 'slot_' + ({ left_arm: 'leftArm', right_arm: 'rightArm' }[s] || s);
      const icon = I[ik] || I['slot_' + ({ left_arm: 'leftArm', right_arm: 'rightArm' }[s] || s)];
      if (icon) { x.imageSmoothingEnabled = false; const ti = tintIcon(icon, T.id === 'common' ? '#E8ECF2' : T.color); const m = s === 'left_arm' && isWeapon(part); x.save(); if (m) { x.translate(32, 0); x.scale(-1, 1); } x.drawImage(ti, 4, 4); x.restore(); el.dataset.icon = ik; }
      else if (P?.st) x.drawImage(partIcon(P.st, P.mirror), 0, 0);
      const kb = el.querySelector('.key'), kk = { left_arm: 'key_LMB', right_arm: 'key_RMB', head: 'key_E', backpack: 'key_SHIFT' }[s];
      if (kb && kk && I[kk] && !kb.querySelector('img')) kb.innerHTML = `<img src="${I[kk].src}" alt="${kb.textContent}">`;
      if ((s === 'left_arm' || s === 'right_arm') && I.overheat_16 && !el.querySelector('.ovh')) el.insertAdjacentHTML('beforeend', `<img class="ovh" src="${I.overheat_16.src}" alt="">`);
      const lb = el.querySelector('.lb');
      lb.textContent = s === 'left_arm' ? 'L·' + (FIRE_MODE_NAME[part?.fireMode] || '') : s === 'right_arm' ? 'R·' + (FIRE_MODE_NAME[part?.fireMode] || '') : SLOT_INFO[s].short;
    }
    const pk = PACK_UI[p.st.packType] || PACK_UI.jet, sk = SKILL_UI[p.st.skill] || ['SKILL', '技能'];
    this.set('packLbl', p.st.packType === 'auto_weapon' && p.st.pk.drones ? 'DRONE' : pk[0]); this.set('packSub', p.st.packType === 'auto_weapon' && p.st.pk.drones ? '集火' : pk[1]);
    this.set('skillLbl', sk[0]); this.set('skillSub', sk[1]);
    $('btnPack').style.setProperty('--pc', pk[2]);
    this.set('lArmSub', FIRE_MODE_NAME[p.equip.left_arm?.fireMode] || '左手'); this.set('rArmSub', FIRE_MODE_NAME[p.equip.right_arm?.fireMode] || '右手');
    const I = assets.hud?.icons || {};
    if (I.swap_24) for (const id of ['btnSwapL', 'btnSwapR', 'btnSwap']) { const b = $(id); if (b && !b.querySelector('img.si')) b.insertAdjacentHTML('afterbegin', `<img class="si" src="${I.swap_24.src}" alt="">`); }
    if (this.tipSlot) this.showTip(this.tipSlot, this.slotEls[this.tipSlot]);
  }
  showTip(slot, el) {
    const g = this.game; if (!g) return; const part = g.player.equip[slot]; if (!part) return;
    const T = tierOf(part), tip = $('tip'); this.tipSlot = slot;
    const rows = partStats(part).map(([l, v, , f]) => `<span>${l}</span><b>${f(v)}</b>`).join('');
    const aff = part.affixes.map((a) => `<i>${a.name}</i>`).join('');
    tip.innerHTML = `<div class="t-h" style="color:${T.color}">${part.name}</div><div class="t-s">${SLOT_INFO[slot].name} · ${T.name} · ${partKind(part)}</div><div class="t-g">${rows}</div>${aff ? `<div class="t-a">${aff}</div>` : ''}`;
    tip.classList.remove('hidden');
    const r = el.getBoundingClientRect(); tip.style.left = Math.round(r.left) + 'px'; tip.style.top = Math.round(r.bottom + 6) + 'px';
  }
  hideTip() { this.tipSlot = null; $('tip').classList.add('hidden'); }
  bounceSlot(slot) { const el = this.slotEls[slot]; if (!el) return; el.classList.remove('bounce'); void el.offsetWidth; el.classList.add('bounce'); }
  updateSlots(g) {
    const p = g.player;
    for (const h of ['left_arm', 'right_arm']) {
      const A = p.arms[h], part = p.equip[h], el = this.slotEls[h]; if (!A || !part) continue;
      const s = part.stats, heat = s.heatMax ? A.heat / s.heatMax : part.fireMode === 'guard' ? (A.guardMax ? A.guardHp / A.guardMax : 0) : 0;
      const cd = part.fireMode === 'lockon' ? Math.max(0, A.cd) / s.cooldown : part.fireMode === 'guard' ? (A.broken > 0 ? A.broken / s.brokenLock : A.bashCd / s.bashCooldown) : 0;
      el.style.setProperty('--cd', (Math.min(1, cd) * 360).toFixed(0) + 'deg');
      el.style.setProperty('--heat', (Math.min(1, heat) * 100).toFixed(0) + '%');
      el.style.setProperty('--hc', part.fireMode === 'guard' ? (A.broken > 0 ? '#FF5A4A' : '#6FE6FF') : heat > 0.9 ? '#FF5A4A' : heat > 0.6 ? '#FFC24A' : '#5BE08A');
      el.classList.toggle('over', A.over > 0 || A.broken > 0);
      el.classList.toggle('hasheat', !!s.heatMax || part.fireMode === 'guard');
      el.classList.toggle('active', !!(A.firing || A.guard || A.stage >= 0 || A.locks?.length));
    }
    const hk = p.skillMax ? p.skillCd / p.skillMax : 0;
    this.slotEls.head.style.setProperty('--cd', (hk * 360).toFixed(0) + 'deg'); this.slotEls.head.classList.toggle('ready', hk <= 0 && !p.paint);
    this.slotEls.head.classList.toggle('active', !!p.paint || p.empT > 0 || g.chronoT > 0 || p.stealth > 0);
    const K = p.st.pk, pmax = K.boostCooldown ?? K.dashCooldown ?? K.salvoCooldown ?? K.focusCooldown ?? 1, pk = (p.packCd || 0) / (pmax * p.st.packCdMul);
    this.slotEls.backpack.style.setProperty('--cd', (Math.min(1, pk) * 360).toFixed(0) + 'deg'); this.slotEls.backpack.classList.toggle('ready', pk <= 0);
    const tor = this.slotEls.torso;
    if (p.st.passive === 'furnace') { tor.classList.add('hasheat'); tor.style.setProperty('--heat', ((p.overloadT > 0 ? p.overloadT / 5 : (p.overload || 0) / 100) * 100).toFixed(0) + '%'); tor.style.setProperty('--hc', '#FF8A1F'); }
    else if (p.st.passive === 'redline') { tor.classList.toggle('active', !!p.redline); tor.classList.remove('hasheat'); }
    else tor.classList.remove('hasheat');
    tor.classList.toggle('active', !!p.redline || p.overloadT > 0);
    this.slotEls.legs.classList.toggle('active', !!p.brace || p.driftT > 0);
    // 触屏按钮冷却扇区
    $('btnSkill').style.setProperty('--cd', (hk * 360).toFixed(0) + 'deg'); $('btnSkill').classList.toggle('ready', hk <= 0);
    $('btnPack').style.setProperty('--cd', (Math.min(1, pk) * 360).toFixed(0) + 'deg'); $('btnPack').style.setProperty('--en', ((p.energy / p.energyMax) * 360).toFixed(0) + 'deg');
  }
  // ---------------- 对比浮卡 ----------------
  updateCompare(g) {
    const l = g.nearLoot, el = $('compare'), touch = this.input.touchMode;
    const show = !!l && !g.player.dead && !g.chestSelect;
    const key = show ? `${l.part.uid}:${g.loadoutVersion}:${touch}:${g.nearList?.length}` : '';
    for (const id of ['btnSwapL', 'btnSwapR', 'btnSwap']) $(id).classList.add('hidden');
    if (!show) { if (this.cmpKey) { el.classList.add('hidden'); this.cmpKey = ''; } return; }
    const part = l.part, wpn = isWeapon(part);
    if (touch) {
      if (wpn) { $('btnSwapL').classList.remove('hidden'); $('btnSwapR').classList.remove('hidden'); const wk = g.weakerHand(); $('btnSwapL').classList.toggle('rec', wk === 'left_arm'); $('btnSwapR').classList.toggle('rec', wk === 'right_arm'); }
      else $('btnSwap').classList.remove('hidden');
    }
    if (key === this.cmpKey) return;
    this.cmpKey = key; this.placeCompare();
    const T = tierOf(part), E = g.player.equip;
    $('cmpName').textContent = part.name; $('cmpName').style.color = T.color;
    $('cmpTier').innerHTML = T.name + (l.removed ? ` · ${assets.hud?.icons?.detached_12 ? `<img class="dt" src="${assets.hud.icons.detached_12.src}" alt="">` : ''}已拆下` : ''); $('cmpTier').style.color = T.color;
    $('cmpKind').textContent = (wpn ? '武器' : SLOT_INFO[part.slot].name) + ' · ' + partKind(part);
    $('cmpAff').innerHTML = part.affixes.map((a) => `<i>${a.name}</i>`).join('');
    const cell = (r) => `<span class="${r.better > 0 ? 'up' : r.better < 0 ? 'dn' : ''}">${r.cur}${r.diff ? ` ${r.better > 0 ? '↑' : '↓'}${r.diff}` : ''}</span>`;
    if (wpn) {
      const A = compareParts(E.left_arm, part), B = compareParts(E.right_arm, part);
      $('cmpBody').className = 'cmp-grid w';
      $('cmpBody').innerHTML = `<span class="h"></span><span class="h">新</span><span class="h">左·${E.left_arm?.name || '—'}</span><span class="h">右·${E.right_arm?.name || '—'}</span>` +
        A.map((r, i) => `<span>${r.label}</span><b>${r.next}</b>${cell(r)}${cell(B[i])}`).join('');
    } else {
      const R = compareParts(E[part.slot], part);
      $('cmpBody').className = 'cmp-grid';
      $('cmpBody').innerHTML = `<span class="h"></span><span class="h">当前</span><span class="h">新</span><span class="h"></span>` + R.map((r) => `<span>${r.label}</span><span>${r.cur}</span><b>${r.next}</b><span class="${r.better > 0 ? 'up' : r.better < 0 ? 'dn' : ''}">${r.diff ? (r.better > 0 ? '↑' : '↓') + r.diff : ''}</span>`).join('');
    }
    const more = g.nearList?.length > 1 ? ` · 滚轮切换 (${g.nearList.length})` : '';
    $('cmpHint').textContent = touch ? (wpn ? '点 装左手 / 装右手' : '点 换装') : (wpn ? 'F 换右手 · G 换左手' : 'F 换装') + more;
    el.classList.remove('hidden');
  }
  update(g, dt = 1 / 60) {
    const p = g.player;
    if (this.slotVer !== g.loadoutVersion) { this.slotVer = g.loadoutVersion; this.refreshSlots(g); }
    this.drawBars(g, dt);
    this.updateSlots(g);
    this.updateCompare(g);
    this.updateChestPick(g);
    this.set('wave', `${g.wave}`); this.set('kills', `${g.kills}`); this.set('score', `${g.score}`);
    this.set('combo', g.combo >= 2 ? `${g.combo}x` : '');
    const canSlam = g.canDive();
    this.set('alt', p.z > 1 ? `ALT ${Math.round(p.z)}${canSlam && !this.input.touchMode ? ' · C' : ''}` : '');
    if (this._slam !== canSlam) { this._slam = canSlam; $('btnSlam').classList.toggle('ready', canSlam); }
    this.set('mechTag', g.presetKey || 'B');
    this.set('linkTag', g.linked ? '联动' : '分手'); $('btnLink2').classList.toggle('on', !!g.linked);
    this.viewBtns.forEach((b, i) => { const on = g.cam.viewIndex === i; if (b._on !== on) { b._on = on; b.classList.toggle('on', on); } });
    this.set('viewName', g.cam.view.name);
    // 实际键位提示（桌面）
    const E = p.equip, skill = SKILL_UI[p.st.skill]?.[1] || '技能', pk = p.st.packType === 'jet' ? '爆发升空' : p.st.packType === 'dash' ? '冲刺' : p.st.pk.drones ? '无人机集火' : '导弹齐射';
    this.set('keyhint', `LMB ${FIRE_MODE_NAME[E.left_arm?.fireMode] || ''}${g.linked ? '＋右手' : ''} · RMB ${FIRE_MODE_NAME[E.right_arm?.fireMode] || ''} · L ${g.linked ? '联动' : '分手'} · Space 跳${p.st.packType === 'jet' ? '/按住推力' : ''} · Shift ${pk} · E ${skill} · C 俯冲 · F/G 换装 · Z/X 旋转`);
    // 主角走到 HUD 背后时淡出
    const r = g.renderer?.canvas; if (r && g.cam) {
      const [sx, sy] = g.cam.project(p.x, p.y, p.z + 10, g.cam.ox, g.cam.oy), k = r.clientWidth / r.width;
      const hb = $('hud').getBoundingClientRect(), x = sx * k, y = sy * k;
      $('hud').classList.toggle('fade', x > hb.left - 10 && x < hb.right + 10 && y > hb.top - 10 && y < hb.bottom + 10);
    }
  }
  banner(t) { const b = $('banner'); b.textContent = t; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }
  toast(t, col = '#FFC24A') { const b = $('toast'); b.textContent = t; b.style.color = col; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }
  flash(col = '#ffffff') { const v = $('flash'); v.style.background = col; v.classList.remove('go'); void v.offsetWidth; v.classList.add('go'); }
  slamFlash() { this.flash('#ffffff'); }
  // ---------------- 开箱选择面板 ----------------
  bindChestPick() {
    const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
    const bind = (id, fn) => { const el = $(id); if (!el) return; el.addEventListener('pointerdown', (e) => { stop(e); fn(); this.input.onAnyInput?.(); }); el.addEventListener('click', stop); };
    bind('cpEquipL', () => this.game?.chooseChestPart('left_arm'));
    bind('cpEquipR', () => this.game?.chooseChestPart('right_arm'));
    bind('cpEquip', () => { const p = this.game?.chestPickPart(); if (p) this.game.chooseChestPart(p.slot); });
    bind('cpDiscard', () => this.game?.discardChestPart());
    bind('cpLeave', () => this.game?.closeChestSelect());
    bind('cpClose', () => this.game?.closeChestSelect());
    $('chestPick')?.addEventListener('pointerdown', (e) => { if (e.target.id === 'chestPick') { stop(e); this.game?.closeChestSelect(); } });
  }
  showChestPick(g) { this.refreshChestPick(g || this.game); }
  hideChestPick() {
    const el = $('chestPick'); if (el) el.classList.add('hidden');
    document.body.classList.remove('chest-pick');
    this.cpKey = '';
  }
  updateChestPick(g) { if (g.chestSelect) this.refreshChestPick(g); else if (this.cpKey) this.hideChestPick(); }
  refreshChestPick(g) {
    const S = g?.chestSelect, el = $('chestPick'); if (!el) return;
    if (!S?.items.length) { this.hideChestPick(); return; }
    const touch = this.input.touchMode, part = S.items[S.pick], T = tierOf(part), wpn = isWeapon(part);
    const key = S.items.map((p) => p.uid || p.id + p.rarity).join('|') + ':' + S.pick + ':' + g.loadoutVersion + ':' + touch;
    document.body.classList.add('chest-pick');
    el.classList.remove('hidden');
    if (key === this.cpKey) return;
    this.cpKey = key;
    const list = $('cpList'); list.innerHTML = '';
    S.items.forEach((p, i) => {
      const it = document.createElement('button'); it.type = 'button'; it.className = 'cp-item' + (i === S.pick ? ' on' : ''); it.dataset.i = String(i);
      const t = tierOf(p), cv = document.createElement('canvas'); cv.width = 32; cv.height = 32;
      const st = partArt(p.id); if (st) cv.getContext('2d').drawImage(partIcon(st, false), 0, 0);
      const meta = document.createElement('div');
      meta.innerHTML = `<div class="nm" style="color:${t.color}">${p.name}</div><div class="sub">${t.name} · ${isWeapon(p) ? '武器' : (SLOT_INFO[p.slot]?.name || p.slot)} · ${partKind(p)}</div>`;
      it.append(cv, meta);
      it.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (g.chestSelect) { g.chestSelect.pick = i; this.cpKey = ''; this.refreshChestPick(g); } });
      list.appendChild(it);
    });
    const E = g.player.equip, box = $('cpCompare');
    const cell = (r) => `<span class="${r.better > 0 ? 'up' : r.better < 0 ? 'dn' : ''}">${r.cur}${r.diff ? ` ${r.better > 0 ? '↑' : '↓'}${r.diff}` : ''}</span>`;
    if (wpn) {
      const A = compareParts(E.left_arm, part), B = compareParts(E.right_arm, part);
      box.innerHTML = `<div class="cmp-grid w"><span class="h"></span><span class="h">新</span><span class="h">左·${E.left_arm?.name || '—'}</span><span class="h">右·${E.right_arm?.name || '—'}</span>` +
        A.map((r, i) => `<span>${r.label}</span><b>${r.next}</b>${cell(r)}${cell(B[i])}`).join('') + '</div>';
    } else {
      const R = compareParts(E[part.slot], part);
      box.innerHTML = `<div class="cmp-grid"><span class="h"></span><span class="h">当前</span><span class="h">新</span><span class="h"></span>` +
        R.map((r) => `<span>${r.label}</span><span>${r.cur}</span><b>${r.next}</b><span class="${r.better > 0 ? 'up' : r.better < 0 ? 'dn' : ''}">${r.diff ? (r.better > 0 ? '↑' : '↓') + r.diff : ''}</span>`).join('') + '</div>';
    }
    $('cpEquipL').classList.toggle('hidden', !wpn);
    $('cpEquipR').classList.toggle('hidden', !wpn);
    $('cpEquip').classList.toggle('hidden', wpn);
    const ks = touch;
    $('cpEquipL').textContent = ks ? '装左手' : '装左手 · G';
    $('cpEquipR').textContent = ks ? '装右手' : '装右手 · F';
    $('cpEquip').textContent = ks ? '换装' : '换装 · F';
    $('cpDiscard').textContent = ks ? '丢弃' : '丢弃 · Q';
    $('cpLeave').textContent = ks ? '留下并继续' : '留下并继续 · Esc';
  }
  pause(on) { $('pause').classList.toggle('hidden', !on); }
  hurt() { const v = $('vignette'); v.classList.remove('hit'); void v.offsetWidth; v.classList.add('hit'); }
  gameOver(on, g) {
    $('over').classList.toggle('hidden', !on);
    if (on && g) $('overStats').textContent = `波次 ${g.wave} · 击杀 ${g.kills} · 最高连击 ${g.bestCombo} · 得分 ${g.score}`;
  }
}
void catalog;
