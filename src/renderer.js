// Canvas 2D Sprite-Stacking 渲染器：低分辨率内部画布 + 最近邻放大；
// 地面烘焙成纹理按相机仿射变换绘制；所有切片沿屏幕竖轴（相机垂直轴）偏移堆叠；
// 障碍物 / 机甲 / 子弹 / 粒子统一按相机空间深度排序，并用障碍物约束修正前后遮挡。
import { assets, obstacleStack } from './assets.js';
import { installV02 } from './render_v02.js';

const TAU = Math.PI * 2;

export class Renderer {
  constructor(canvas, world) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.world = world;
    this.buildGround();
  }
  resize(W, H) { this.canvas.width = W; this.canvas.height = H; this.ctx.imageSmoothingEnabled = false; }

  buildGround() {
    const w = this.world.w, h = this.world.h, M = 120; // 地面纹理外扩边距，边界墙外也有地面
    const g = document.createElement('canvas'); g.width = w + M * 2; g.height = h + M * 2; this.groundM = M;
    const c = g.getContext('2d');
    const img = c.createImageData(g.width, g.height), d = img.data;
    let s = 1234567;
    const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let y = 0; y < g.height; y++) for (let x = 0; x < g.width; x++) {
      const wx = x - M, wy = y - M, i = (y * g.width + x) * 4;
      const inside = wx >= 0 && wy >= 0 && wx < w && wy < h;
      const n = rnd() * 14 + (((wx >> 3) * 7 + (wy >> 3) * 13) % 5) * 1.5;
      let r = 46 + n, gg = 50 + n, b = 56 + n;
      if (inside && ((wx % 64 === 0) || (wy % 64 === 0))) { r -= 12; gg -= 12; b -= 10; }        // 钢板接缝
      if (inside && (wx % 64 === 2) && (wy % 64 === 2)) { r += 30; gg += 30; b += 30; }           // 铆钉
      if (!inside) { r = 30 + n * 0.6; gg = 33 + n * 0.6; b = 37 + n * 0.6; }
      d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    c.translate(M, M);
    // 中央停机坪标记
    c.strokeStyle = 'rgba(232,178,28,0.55)'; c.lineWidth = 3; c.setLineDash([10, 8]);
    c.beginPath(); c.arc(w / 2, h / 2, 90, 0, TAU); c.stroke(); c.setLineDash([]);
    c.lineWidth = 2; c.strokeStyle = 'rgba(232,178,28,0.35)'; c.beginPath(); c.arc(w / 2, h / 2, 60, 0, TAU); c.stroke();
    c.fillStyle = 'rgba(232,178,28,0.4)'; c.font = 'bold 26px monospace'; c.textAlign = 'center'; c.fillText('M-01', w / 2, h / 2 + 9);
    // 边缘警示条
    for (let x = 0; x < w; x += 16) { c.fillStyle = (x / 16) % 2 ? 'rgba(232,178,28,0.45)' : 'rgba(20,20,20,0.45)'; c.fillRect(x, 4, 16, 8); c.fillRect(x, h - 12, 16, 8); }
    for (let y = 0; y < h; y += 16) { c.fillStyle = (y / 16) % 2 ? 'rgba(232,178,28,0.45)' : 'rgba(20,20,20,0.45)'; c.fillRect(4, y, 8, 16); c.fillRect(w - 12, y, 8, 16); }
    // 油渍
    for (let k = 0; k < 60; k++) { const x = rnd() * w, y = rnd() * h, r = 8 + rnd() * 26; const gr = c.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(10,12,16,0.35)'); gr.addColorStop(1, 'rgba(10,12,16,0)'); c.fillStyle = gr; c.fillRect(x - r, y - r, r * 2, r * 2); }
    // 障碍物静态接触阴影（世界锁定的环境光遮蔽）
    for (const o of this.world.obstacles) {
      const off = Math.min(14, o.h * 0.25);
      c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(o.x + off * 0.4, o.y + off * 0.6, o.w, o.d);
      c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(o.x - 2, o.y - 2, o.w + 4, o.d + 4);
    }
    this.ground = g; this.groundCtx = c;
  }
  /** 地面焦痕（直接画进地面纹理，永久保留） */
  scorch(x, y, r, a = 0.55) {
    const c = this.groundCtx, gr = c.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(8,6,6,${a})`); gr.addColorStop(0.6, `rgba(20,14,10,${a * 0.6})`); gr.addColorStop(1, 'rgba(20,14,10,0)');
    c.fillStyle = gr; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    c.fillStyle = `rgba(0,0,0,${a * 0.5})`;
    for (let i = 0; i < 6; i++) { const ang = Math.random() * TAU, l = r * (0.8 + Math.random() * 0.7); c.fillRect(x + Math.cos(ang) * l, y + Math.sin(ang) * l, 2, 2); }
  }

  // ---- 基础绘制 ----
  drawStack(st, frame, x, y, z, ang, flash, alpha = 1) {
    if (!st) return;
    const cam = this.cam, ctx = this.ctx;
    const [px, py] = cam.project(x, y, z, this.ox, this.oy);
    const s = (st.scale ?? 1) * cam.zoom, sq = cam.squash, rot = ang - cam.yaw - (st.facing || 0);
    const cs = Math.cos(rot), sn = Math.sin(rot), kx = st.sx || 1, ky = st.sy || 1;
    const a = s * cs * kx, b = s * sq * sn * kx, c = -s * sn * ky, d = s * sq * cs * ky;
    const step = (st.layerH || 1) * (st.scale ?? 1) * cam.spacing * cam.zoom;
    const rep = Math.max(1, Math.ceil(step - 0.15));
    const img = flash === 'warn' ? st.warn : flash === 'red' ? (st.hitRed || st.flash) : flash ? st.flash : st.canvas, W = st.w, H = st.h, pvx = st.pivot ? st.pivot[0] : W / 2, pvy = st.pivot ? st.pivot[1] : H / 2;
    const F = st.frames || 1, fy = (((frame % F) + F) % F) * H, map = st.layerMap;
    const ex = Math.round(px);
    if (alpha !== 1) ctx.globalAlpha = alpha;
    for (let i = 0; i < st.count; i++) {
      const sxi = (map ? map[i] : i) * W;
      for (let r = 0; r < rep; r++) {
        ctx.setTransform(a, b, c, d, ex, Math.round(py - (i + r / rep) * step));
        ctx.drawImage(img, sxi, fy, W, H, -pvx, -pvy, W, H);
      }
    }
    if (alpha !== 1) ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  shadow(x, y, surf, z, r) {
    const cam = this.cam, ctx = this.ctx, hgt = Math.max(0, z - surf);
    const k = Math.max(0.45, 1 - hgt / 140), al = 0.46 * Math.max(0.38, 1 - hgt / 170); // 随高度缩小变淡
    const [sx, sy] = cam.project(x, y, surf, this.ox, this.oy);
    ctx.fillStyle = `rgba(0,0,0,${al})`;
    ctx.beginPath(); ctx.ellipse(sx, sy, r * k * cam.zoom, r * k * cam.zoom * cam.squash, 0, 0, TAU); ctx.fill();
  }

  /** 脚下 1px 地面环（ART_SPEC：敌机红 35%，主角青 35%，精英金色） */
  groundRing(e) {
    const cam = this.cam, ctx = this.ctx;
    const [sx, sy] = cam.project(e.x, e.y, e._surf || 0, this.ox, this.oy);
    const col = e.kind === 'player' ? '62,242,255' : (e.def?.ring || '255,59,59');
    ctx.strokeStyle = `rgba(${col},0.35)`; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(Math.round(sx), Math.round(sy), (e.r + 3) * cam.zoom, (e.r + 3) * cam.zoom * cam.squash, 0, 0, TAU); ctx.stroke();
  }
  /** 俯冲重击的永久地裂纹（画进地面纹理） */
  crack(x, y, R) {
    const c = this.groundCtx; c.strokeStyle = 'rgba(10,8,8,0.55)'; c.lineWidth = 1.5;
    for (let i = 0; i < 9; i++) {
      let a = (i / 9) * TAU + Math.random() * 0.5, px = x, py = y; c.beginPath(); c.moveTo(px, py);
      for (let k = 0; k < 5; k++) { a += (Math.random() - 0.5) * 0.9; const l = R * (0.15 + Math.random() * 0.2); px += Math.cos(a) * l; py += Math.sin(a) * l; c.lineTo(px, py); }
      c.stroke();
    }
  }
  /** 深度键：默认为相机空间 ry，再用附近障碍物约束修正（在顶部 / 在前 / 在后） */
  depthKey(x, y, z, r) {
    const cam = this.cam; const ry = cam.rot(x, y)[1], rx = cam.rot(x, y)[0];
    let lo = -Infinity, hi = Infinity;
    for (const o of this.world.near(x, y, r + 50)) {
      if (o._key === undefined) continue;
      if (rx + r < o._rxMin || rx - r > o._rxMax) continue;       // 屏幕上不重叠，无需约束
      const inside = x + r > o.x && x - r < o.x + o.w && y + r > o.y && y - r < o.y + o.d;
      if (inside && z >= o.h - 1) { lo = Math.max(lo, o._key); continue; }
      const cx = Math.max(o.x, Math.min(x, o.x + o.w)), cy = Math.max(o.y, Math.min(y, o.y + o.d));
      const dry = ry - cam.rot(cx, cy)[1];
      if (dry >= -0.01) lo = Math.max(lo, o._key); else hi = Math.min(hi, o._key);
    }
    if (lo === -Infinity && hi === Infinity) return ry;
    if (lo >= hi) return lo + 0.001;
    if (ry > lo && ry < hi) return ry;
    const e = Math.min(0.01, (hi - lo) / 2);
    return ry <= lo ? lo + e : hi - e;
  }

  render(game, dt) {
    const ctx = this.ctx, cam = game.cam, W = this.canvas.width, H = this.canvas.height;
    this.cam = cam; this.game = game; this.ox = cam.ox; this.oy = cam.oy;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#15171c'; ctx.fillRect(0, 0, W, H);
    // 地面
    const M = this.groundM;
    ctx.setTransform(cam.zoom * cam.cos, -cam.zoom * cam.squash * cam.sin, cam.zoom * cam.sin, cam.zoom * cam.squash * cam.cos, this.ox, this.oy);
    // 上式等价于 translate(o)·scale(z, z·sq)·rotate(-yaw)；再平移到相机中心
    ctx.transform(1, 0, 0, 1, -cam.x - M, -cam.y - M);
    ctx.drawImage(this.ground, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // 预计算障碍物深度与屏幕 rx 范围
    const vis = [];
    const margin = 80 / Math.max(0.2, cam.zoom);
    for (const o of this.world.obstacles) {
      const [rx, ry] = cam.rot(o.cx, o.cy);
      const half = Math.hypot(o.w, o.d) / 2;
      const scrX = rx * cam.zoom + this.ox, scrY = ry * cam.squash * cam.zoom + this.oy;
      const visible = scrX > -half * cam.zoom - 20 && scrX < W + half * cam.zoom + 20 && scrY > -half * cam.zoom * cam.squash - 20 && scrY - o.h * cam.spacing * cam.zoom < H + half * cam.zoom + 20;
      o._key = ry;
      let mn = Infinity, mx = -Infinity;
      for (const [qx, qy] of [[o.x, o.y], [o.x + o.w, o.y], [o.x, o.y + o.d], [o.x + o.w, o.y + o.d]]) { const v = cam.rot(qx, qy)[0]; if (v < mn) mn = v; if (v > mx) mx = v; }
      o._rxMin = mn; o._rxMax = mx;
      if (visible) vis.push(o);
    }
    void margin;

    // 地面层：刷怪标记、震荡环、地面阴影（站在地面上的物体）
    for (const m of game.spawnMarks) {
      const [sx, sy] = cam.project(m.x, m.y, 0, this.ox, this.oy); const k = 1 - m.t / m.T;
      ctx.strokeStyle = `rgba(255,60,60,${0.4 + 0.5 * Math.abs(Math.sin(m.t * 12))})`; ctx.lineWidth = Math.max(1, cam.base);
      ctx.beginPath(); ctx.ellipse(sx, sy, (10 + 14 * k) * cam.zoom, (10 + 14 * k) * cam.zoom * cam.squash, 0, 0, TAU); ctx.stroke();
    }
    const RS = assets.vfx.ring;
    for (const p of game.particles) if (p.type === 'ringsprite' && RS?.img) { // 落地冲击环序列帧（美术），scale(1, squash)
      const k = p.t / p.life, f = Math.min(RS.frames - 1, Math.floor(k * RS.frames));
      const [sx, sy] = cam.project(p.x, p.y, p.z, this.ox, this.oy), sc = (2 * p.R * cam.zoom) / RS.frameW;
      ctx.setTransform(sc, 0, 0, sc * cam.squash, Math.round(sx), Math.round(sy));
      ctx.drawImage(RS.img, f * RS.frameW, (p.row % RS.rows.length) * RS.frameH, RS.frameW, RS.frameH, -RS.anchor[0], -RS.anchor[1], RS.frameW, RS.frameH);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    for (const p of game.particles) if (p.type === 'ring') {
      const k = p.t / p.life, R = p.r0 + (p.r1 - p.r0) * Math.sqrt(k);
      const [sx, sy] = cam.project(p.x, p.y, p.z, this.ox, this.oy);
      ctx.strokeStyle = `rgba(${p.col},${(1 - k) * 0.9})`; ctx.lineWidth = Math.max(1, (1 - k) * 6 * cam.base);
      ctx.beginPath(); ctx.ellipse(sx, sy, R * cam.zoom, R * cam.zoom * cam.squash, 0, 0, TAU); ctx.stroke();
    }
    // v0.2 地面层：空投预警圈 / 宝箱驻留环 / 零件品质地环 / 弱点标记 / 扫描扇面
    for (const c of game.chests) this.drawChestGround(c, game);
    for (const l of game.loot) this.drawLootGround(l, game);
    this.drawEnemyMarks(game);
    for (const p of game.particles) if (p.type === 'scan') this.drawV02Particle(p);
    const ents = [game.player, ...game.enemies].filter((e) => e && !e.dead);
    if (game.decoy) { const D = game.decoy; this.shadow(D.x, D.y, 0, D.z, 12); }
    for (const e of ents) {
      e._surf = this.world.surfaceAt(e.x, e.y, e.z + 0.5, e.r);
      if (e._surf < 1) { this.shadow(e.x, e.y, 0, e.z, e.r * 1.15); if (e.z < 2) this.groundRing(e); }
    }
    for (const b of game.bullets) if (this.world.surfaceAt(b.x, b.y, b.z) < 1) this.shadow(b.x, b.y, 0, b.z, 2.2);

    // 排序绘制
    const list = [];
    for (const o of vis) list.push({ k: o._key, t: 0, o });
    for (const e of ents) list.push({ k: this.depthKey(e.x, e.y, e.z, e.r), t: 1, o: e });
    for (const b of game.bullets) list.push({ k: this.depthKey(b.x, b.y, b.z, 2), t: 2, o: b });
    for (const p of game.particles) if (p.type !== 'ring' && p.type !== 'ringsprite' && p.type !== 'scan') list.push({ k: this.depthKey(p.x, p.y, p.z, 1), t: 3, o: p });
    for (const c of game.chests) list.push({ k: this.depthKey(c.x, c.y, c.z, c.r), t: 4, o: c });
    for (const l of game.loot) list.push({ k: this.depthKey(l.x, l.y, l.z, 4), t: 5, o: l });
    if (game.decoy) list.push({ k: this.depthKey(game.decoy.x, game.decoy.y, game.decoy.z, 11), t: 6, o: game.decoy });
    if (game.player && !game.player.dead) for (const d of game.player.drones || []) list.push({ k: this.depthKey(d.x, d.y, d.z, 2), t: 7, o: d });
    list.sort((a, b) => a.k - b.k);
    for (const it of list) {
      if (it.t === 0) { const o = it.o; this.drawStack(obstacleStack(o.type, o.w, o.d, o.h), 0, o.cx, o.cy, 0, 0, false); }
      else if (it.t === 1) this.drawEntity(it.o, game);
      else if (it.t === 2) this.drawBullet(it.o);
      else if (it.t === 3) this.drawParticle(it.o);
      else if (it.t === 4) this.drawChest(it.o, game);
      else if (it.t === 5) this.drawLoot(it.o, game);
      else if (it.t === 6) { const D = it.o, fl = D.flash > 0; D.flash = Math.max(0, (D.flash || 0) - dt); this.drawMech({ ...D, vx: 0, vy: 0, grounded: true, walk: 0 }, fl, 0.45 + 0.2 * Math.sin(game.time * 20), game.player); }
      else if (it.t === 7) this.drawDrone(it.o);
    }
    this.drawBeams(game);
    this.drawOverlays(game);
    this.drawEdgeArrows(game);
  }

  drawEntity(e, game) {
    const A = assets.stacks;
    if (e._surf >= 1) { this.shadow(e.x, e.y, e._surf, e.z, e.r * 1.15); if (e.z - e._surf < 2) this.groundRing(e); }
    // 受击：先纯白 ~33ms 再 1 帧 #FF3B3B；攻击前摇：12Hz 在普通 / telegraph 切片之间交替
    const flash = e.flash > 0.018 ? true : e.flash > 0 ? 'red' : (e.warn && Math.floor(performance.now() / (1000 / 24)) % 2 === 0 ? 'warn' : false);
    if (e.kind === 'player') {
      if (e.jetVis) this.drawJet(e);
      this.drawMech(e, flash, e.stealth > 0 ? 0.4 + 0.15 * Math.sin(performance.now() / 40) : 1);
      this.drawPlayerFx(e);
      return;
    }
    const lower = e.assetLower ? A[e.assetLower] : null, upper = e.assetUpper ? A[e.assetUpper] : null;
    const moving = Math.hypot(e.vx, e.vy) > 12 && e.grounded;
    const frame = lower && lower.frames > 1 ? Math.floor(e.walk) % lower.frames : 0;
    const bob = moving ? Math.abs(Math.sin(e.walk * Math.PI / 2)) * 0.9 : 0;
    const sc = e.drawScale || 1;
    if (lower) this.drawStack(lower, frame, e.x, e.y, e.z, e.legAngle, flash);
    if (upper) {
      const rc = e.recoil || 0;
      const ux = e.x - Math.cos(e.aim) * rc, uy = e.y - Math.sin(e.aim) * rc;
      this.drawStack(upper, 0, ux, uy, e.z + (upper.mountZ || 0) + bob + (e.hover || 0), e.aim, flash);
    }
    void sc; void game;
  }
  /** 背包尾焰序列帧（vfx/jetpack_flame_strip.png，按机体 A/B/C 行），屏幕空间朝下 */
  drawJet(p) {
    const V = assets.vfx.jet, game = this.game; if (!V?.img) return;
    const cam = this.cam, ctx = this.ctx, torso = { mountZ: 11 };
    const row = game.row, f = Math.floor(performance.now() / (1000 / (V.fps || 16))) % V.frames;
    const bx = p.x - Math.cos(p.aim) * 7, by = p.y - Math.sin(p.aim) * 7;
    const [sx, sy] = cam.project(bx, by, p.z + (torso?.mountZ ?? 9) + 4, this.ox, this.oy);
    const k = (V.scale || 0.5) * cam.zoom * (0.85 + Math.random() * 0.3);
    ctx.setTransform(k, 0, 0, k * (1 + Math.min(0.6, Math.max(0, p.vz) / 400)), Math.round(sx), Math.round(sy));
    ctx.drawImage(V.img, f * V.frameW, (row % V.rows.length) * V.frameH, V.frameW, V.frameH, -V.anchor[0], -V.anchor[1], V.frameW, V.frameH);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  drawBullet(b) {
    const ctx = this.ctx, cam = this.cam;
    const [x0, y0] = cam.project(b.x, b.y, b.z, this.ox, this.oy);
    const tl = b.enemy ? 0.025 : 0.035;
    const [x1, y1] = cam.project(b.x - b.vx * tl, b.y - b.vy * tl, b.z - b.vz * tl, this.ox, this.oy);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    if (b.enemy) {
      const ep = assets.vfx.palette?.enemy?.bullet;
      ctx.strokeStyle = b.heavy ? (ep?.heavy_main || 'rgba(255,120,40,0.9)') : (ep?.main || 'rgba(255,40,120,0.95)'); ctx.lineWidth = (b.heavy ? 3.2 : 2.2) * cam.base;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x0, y0); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillRect(x0 - cam.base, y0 - cam.base, cam.base * 2, cam.base * 2);
    } else {
      ctx.strokeStyle = b.col?.main || 'rgba(255,190,60,0.85)'; ctx.lineWidth = 2 * cam.base;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x0, y0); ctx.stroke();
      ctx.strokeStyle = b.col?.core || 'rgba(255,255,220,1)'; ctx.lineWidth = Math.max(1, cam.base * 0.9);
      ctx.beginPath(); ctx.moveTo((x0 + x1) / 2, (y0 + y1) / 2); ctx.lineTo(x0, y0); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  drawParticle(p) {
    if (this.drawV02Particle(p)) return;
    const ctx = this.ctx, cam = this.cam, Z = cam.zoom;
    const [x, y] = cam.project(p.x, p.y, p.z, this.ox, this.oy);
    const k = p.t / p.life;
    switch (p.type) {
      case 'spark': {
        const [x1, y1] = cam.project(p.x - p.vx * 0.03, p.y - p.vy * 0.03, p.z - p.vz * 0.03, this.ox, this.oy);
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = p.col === 'emp' ? `rgba(150,210,255,${1 - k * 0.5})` : p.col === 'holo' ? `rgba(62,242,255,${1 - k})` : p.col === 'gold' ? `rgba(255,210,90,${1 - k})` : k < 0.4 ? 'rgba(255,250,210,1)' : `rgba(255,${(170 - k * 120) | 0},40,${1 - k})`; ctx.lineWidth = Math.max(1, cam.base * 0.8);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x, y); ctx.stroke();
        ctx.globalCompositeOperation = 'source-over'; break;
      }
      case 'flame': if (p.cols) { // 机体配色尾焰
        const s = p.size * (1 - k * 0.7) * Z; ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = (1 - k) * 0.95;
        ctx.fillStyle = p.cols[k < 0.25 ? 0 : k < 0.6 ? 1 : 2]; ctx.fillRect(Math.round(x - s / 2), Math.round(y - s / 2), Math.ceil(s), Math.ceil(s));
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; break;
      } // falls through
      case 'fire': {
        const s = p.size * (p.type === 'fire' ? (0.6 + k * 0.8) : (1 - k * 0.7)) * Z;
        const col = k < 0.15 ? '255,255,230' : k < 0.35 ? '255,220,90' : k < 0.6 ? '255,130,30' : '200,50,20';
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(${col},${(1 - k) * (p.type === 'fire' ? 0.75 : 0.9)})`;
        ctx.fillRect(Math.round(x - s / 2), Math.round(y - s / 2), Math.ceil(s), Math.ceil(s));
        ctx.globalCompositeOperation = 'source-over'; break;
      }
      case 'smoke': {
        const s = p.size * (0.5 + k * 1.2) * Z; ctx.fillStyle = `rgba(${p.col || '70,70,74'},${(1 - k) * (p.alpha || 0.45)})`;
        ctx.beginPath(); ctx.arc(x, y, s / 2, 0, TAU); ctx.fill(); break;
      }
      case 'casing': {
        const s = Z * 1.3; ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.rotate(p.spin);
        ctx.fillStyle = k > 0.8 ? `rgba(200,150,50,${(1 - k) * 5})` : '#e0b04a'; ctx.fillRect(-s * 1.4, -s * 0.6, s * 2.8, s * 1.2);
        ctx.fillStyle = '#fff3b0'; ctx.fillRect(-s * 1.4, -s * 0.6, s * 0.8, s * 0.6); ctx.restore(); break;
      }
      case 'debris': {
        const s = p.size * Z; ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.rotate(p.spin);
        ctx.fillStyle = p.col || '#3a3f48'; ctx.fillRect(-s / 2, -s / 2, s, s * cam.squash + s * 0.4);
        ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(-s / 2, -s / 2, s, s * 0.35); ctx.restore(); break;
      }
      case 'flash': {
        const M = assets.vfx.muzzle;
        if (M?.img && p.row !== undefined) { // 枪口火光序列帧：锚点 (0,8) 放在炮口，按瞄准方向在地面平面内旋转
          const f = Math.min(M.frames - 1, Math.floor(k * M.frames)), sc = (M.scale || 0.6) * Z, rot = p.ang - cam.yaw;
          const cs = Math.cos(rot), sn = Math.sin(rot);
          ctx.globalCompositeOperation = 'lighter';
          ctx.setTransform(sc * cs, sc * cam.squash * sn, -sc * sn, sc * cam.squash * cs, Math.round(x), Math.round(y));
          ctx.drawImage(M.img, f * M.frameW, (p.row % M.rows.length) * M.frameH, M.frameW, M.frameH, -M.anchor[0], -M.anchor[1], M.frameW, M.frameH);
          ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; break;
        }
        const s = p.size * Z * (1 - k * 0.5); ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(255,230,140,${1 - k})`; ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fill();
        ctx.fillStyle = `rgba(255,255,255,${1 - k})`; ctx.beginPath(); ctx.arc(x, y, s * 0.5, 0, TAU); ctx.fill();
        const [ax, ay] = cam.project(p.x + Math.cos(p.ang) * p.size * 2.6, p.y + Math.sin(p.ang) * p.size * 2.6, p.z, this.ox, this.oy);
        ctx.strokeStyle = `rgba(255,220,120,${1 - k})`; ctx.lineWidth = s * 0.7; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ax, ay); ctx.stroke();
        ctx.globalCompositeOperation = 'source-over'; break;
      }
      case 'text': {
        ctx.font = `bold ${Math.round(7 * cam.base)}px monospace`; ctx.textAlign = 'center';
        ctx.fillStyle = `rgba(0,0,0,${1 - k})`; ctx.fillText(p.text, x + 1, y + 1);
        ctx.fillStyle = p.col ? `rgba(${p.col},${1 - k})` : `rgba(255,230,80,${1 - k})`; ctx.fillText(p.text, x, y); break;
      }
    }
  }
  drawOverlays(game) {
    const ctx = this.ctx, cam = this.cam;
    // Bastion 开火前 0.5s：1px 危险红瞄准线
    for (const e of game.enemies) if (e.type === 'bastion' && e.telegraph > 0 && !e.dead) {
      const m = e.muzzleWorld || [e.x, e.y, e.z + 14];
      const [ax, ay] = cam.project(m[0], m[1], m[2], this.ox, this.oy);
      const [bx, by] = cam.project(e.laserX, e.laserY, e.laserZ, this.ox, this.oy);
      ctx.strokeStyle = `rgba(255,59,59,${0.55 + 0.4 * Math.sin(performance.now() / 25)})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(Math.round(ax), Math.round(ay)); ctx.lineTo(Math.round(bx), Math.round(by)); ctx.stroke();
    }
    // 敌人血条
    for (const e of game.enemies) if (!e.dead && e.hp < e.maxHp && e.state !== 'drop') {
      const [x, y] = cam.project(e.x, e.y, e.z + e.def.height + 10, this.ox, this.oy);
      const w = Math.round(e.r * 1.6 * cam.zoom), h = Math.max(2, Math.round(cam.base * 1.3));
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(Math.round(x - w / 2) - 1, Math.round(y) - 1, w + 2, h + 2);
      ctx.fillStyle = e.type === 'heavy' ? '#ff7a3a' : '#ff3d5a'; ctx.fillRect(Math.round(x - w / 2), Math.round(y), Math.round(w * Math.max(0, e.hp / e.maxHp)), h);
    }
    const p = game.player;
    // 触屏瞄准：世界内激光瞄准线 + 准星，开火时闪烁
    if (game.input.touchMode && game.input.touch.aimOn && game.aimWorld && p && !p.dead) {
      const [ax, ay] = cam.project(p.x, p.y, p.z + 16, this.ox, this.oy);
      const [bx, by] = cam.project(game.aimWorld[0], game.aimWorld[1], game.aimWorld[2], this.ox, this.oy);
      ctx.strokeStyle = 'rgba(255,110,110,0.45)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
      const s = (4 + (Math.floor(performance.now() / 60) % 2)) * cam.base;
      ctx.strokeStyle = 'rgba(255,120,120,0.95)'; ctx.lineWidth = Math.max(1, cam.base * 0.7);
      ctx.beginPath(); ctx.arc(bx, by, s, 0, TAU); ctx.moveTo(bx - s * 1.5, by); ctx.lineTo(bx - s * 0.5, by); ctx.moveTo(bx + s * 0.5, by); ctx.lineTo(bx + s * 1.5, by); ctx.stroke();
    }
    // 准星（桌面）
    if (game.aimScreen && !game.input.touchMode && p && !p.dead) {
      const [mx, my] = game.aimScreen, s = 4 * cam.base;
      ctx.strokeStyle = 'rgba(120,255,230,0.9)'; ctx.lineWidth = Math.max(1, cam.base * 0.7);
      ctx.beginPath(); ctx.moveTo(mx - s, my); ctx.lineTo(mx - s / 3, my); ctx.moveTo(mx + s / 3, my); ctx.lineTo(mx + s, my);
      ctx.moveTo(mx, my - s); ctx.lineTo(mx, my - s / 3); ctx.moveTo(mx, my + s / 3); ctx.lineTo(mx, my + s); ctx.stroke();
      // 瞄准点地面投影（帮助读高度）
      if (game.aimWorld) { const [gx, gy] = cam.project(game.aimWorld[0], game.aimWorld[1], 0, this.ox, this.oy); ctx.fillStyle = 'rgba(120,255,230,0.5)'; ctx.fillRect(Math.round(gx) - 1, Math.round(gy) - 1, 2, 2); }
    }
  }
}
Renderer.prototype.setWorld = function (w) { this.world = w; this.buildGround(); };
installV02(Renderer);
