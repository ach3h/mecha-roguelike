// v0.2 渲染扩展：6 部件实时拼装（共享画布绝对层号，同层按 renderOrder 交错绘制 → 遮挡正确）+ 腿部分侧迈步
// + 宝箱 / 地面零件 / 光柱 / 诱饵 / 无人机 / 光束 / 刀光 / 扫描扇面 / 举盾弧 / 锁定框 / 伤害数字 / 屏幕边缘箭头
import { assets, tintIcon } from './assets.js';
import { catalog, tierOf } from './parts.js';
import { HANDS } from './parts.js';

const TAU = Math.PI * 2;
const rgba = (hex, a) => { const n = parseInt(String(hex).slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };

export function installV02(R) {
  Object.assign(R.prototype, {
    /** 为一个 stack 预计算仿射（旋转/镜像/缩放）+ 投影基点 */
    prep(st, x, y, z, ang, mirror = false) {
      const cam = this.cam, [px, py] = cam.project(x, y, z, this.ox, this.oy);
      const s = (st.scale ?? 1) * cam.zoom, sq = cam.squash, rot = ang - cam.yaw - (st.facing || 0);
      const cs = Math.cos(rot), sn = Math.sin(rot), ky = mirror ? -1 : 1;
      return { st, px: Math.round(px), py, a: s * cs, b: s * sq * sn, c: -s * sn * ky, d: s * sq * cs * ky, step: (st.layerH || 1) * (st.scale ?? 1) * cam.spacing * cam.zoom, z };
    },
    /** 玩家（或其全息分身 / 冲刺残影）：腿随移动方向，其余 5 件随瞄准；同一绝对层高交错绘制 */
    drawMech(p, flash = false, alpha = 1, src = null) {
      const P = (src || p).parts; if (!P) return;
      const ctx = this.ctx, img = (st) => (flash === 'red' ? st.hitRed || st.flash : flash ? st.flash : st.canvas);
      const moving = Math.hypot(p.vx || 0, p.vy || 0) > 12 && p.grounded !== false;
      const bob = moving ? Math.abs(Math.sin((p.walk || 0) * Math.PI)) * 0.7 : 0;
      const z0 = p.z + (p.hoverZ ?? src?.hoverZ ?? 0) + ((src || p).st?.legType === 'hover' ? Math.sin(performance.now() / 260) * 0.8 : 0);
      if (alpha !== 1) ctx.globalAlpha = alpha;
      // 腿：48×48 单帧美术 → 膝下层左右两半反相前后摆（真实迈步）；程序化 4 帧则按帧播放
      const L = P.legs?.st;
      if (L) {
        const T = this.prep(L, p.x, p.y, z0, p.legAngle), W = L.w, H = L.h, pvx = L.pivot[0], pvy = L.pivot[1], I = img(L);
        const F = L.frames || 1, fy = F > 1 ? (Math.floor(p.walk || 0) % F) * H : 0;
        const sw = F === 1 && moving ? Math.sin((p.walk || 0) * Math.PI) * 3 : 0, knee = Math.ceil(L.count * 0.45), rep = Math.max(1, Math.ceil(T.step - 0.15));
        for (let i = 0; i < L.count; i++) for (let r = 0; r < rep; r++) {
          ctx.setTransform(T.a, T.b, T.c, T.d, T.px, Math.round(T.py - (i + r / rep) * T.step));
          if (sw && i < knee) {
            const k = 1 - i / knee, lift = Math.max(0, sw) * k;
            ctx.drawImage(I, i * W, fy, W, H / 2, -pvx + sw * k, -pvy - lift * 0.3, W, H / 2);
            ctx.drawImage(I, i * W, fy + H / 2, W, H / 2, -pvx - sw * k, -pvy + H / 2, W, H / 2);
          } else ctx.drawImage(I, i * W, fy, W, H, -pvx, -pvy, W, H);
        }
      }
      // 上身 5 件（ART_SPEC §9.1 compose）：背包 → 身体 → 左手 → 右手 → 头（远近按相机修正左右手顺序）；同一绝对层高交错绘制
      const cam = this.cam, me = src || p, A = me.arms || {}, aim = p.aim, ca = Math.cos(aim), sa = Math.sin(aim);
      const ry = (hand) => { const sg = hand === 'left_arm' ? -1 : 1; return cam.rot(-sa * sg, ca * sg)[1]; };
      const arms = HANDS.filter((h) => P[h]).sort((a, b) => ry(a) - ry(b));
      const order = ['backpack', 'torso', ...arms, 'head'], zb = z0 + (me.upperZ ?? 11) + bob;
      const activeFrame = (s, e) => {
        if ((e.st.frames || 1) < 2) return 0;
        const Ah = A[s];
        if (Ah) return Ah.guard || Ah.spin > 0.12 || Ah.stage >= 0 || Ah.phase === 'dive' || Ah.firing ? 1 : 0;
        if (s === 'backpack') return me.drones?.length || me.salvoQ?.length ? 1 : 0;
        if (s === 'torso') return me.overloadT > 0 || me.redline ? 1 : 0;
        if (s === 'head') return me.paint || me.empT > 0 || me.skillFlash > 0 ? 1 : 0;
        return 0;
      };
      const items = [];
      for (const s of order) {
        const e = P[s]; if (!e) continue;
        const st = e.st, Ah = A[s] || {}, rc = Ah.recoil || 0, k = st.scale ?? 0.5;
        let x = p.x - ca * rc, y = p.y - sa * rc, ang = aim, dx = e.dx, dy = e.dy;
        if (e.sh && Ah.swing) { // 手臂绕肩关节摆动（刀光 / 举盾）
          x += (ca * e.sh[0] - sa * e.sh[1]) * k; y += (sa * e.sh[0] + ca * e.sh[1]) * k; ang = aim + Ah.swing;
          dx -= e.sh[0]; dy -= e.mirror ? -e.sh[1] : e.sh[1];
        }
        const T = this.prep(st, x, y, zb, ang, e.mirror);
        T.L0 = e.L0; T.dx = dx; T.dy = dy; T.fy = activeFrame(s, e) * st.h; T.img = img(st); items.push(T);
      }
      let maxL = 0; for (const T of items) maxL = Math.max(maxL, T.L0 + T.st.count);
      for (let Lv = 0; Lv < maxL; Lv++) for (const T of items) {
        const i = Lv - T.L0, st = T.st; if (i < 0 || i >= st.count) continue;
        const rep = Math.max(1, Math.ceil(T.step - 0.15));
        for (let r = 0; r < rep; r++) { ctx.setTransform(T.a, T.b, T.c, T.d, T.px, Math.round(T.py - (Lv + r / rep) * T.step)); ctx.drawImage(T.img, i * st.w, T.fy, st.w, st.h, T.dx, T.dy, st.w, st.h); }
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (alpha !== 1) ctx.globalAlpha = 1;
    },
    drawPlayerFx(p) {
      const ctx = this.ctx, cam = this.cam;
      // 举盾弧（110°）+ 格挡脉冲
      for (const h of HANDS) {
        const A = p.arms[h], part = p.equip[h]; if (part?.fireMode !== 'guard' || !A) continue;
        if (!A.guard && A.pulse <= 0) continue;
        const arc = part.stats.guardArcDeg * Math.PI / 180, R = p.r + 9, n = 12, k = A.guardHp / A.guardMax;
        ctx.strokeStyle = A.pulse > 0 ? 'rgba(255,255,255,0.95)' : `rgba(${k > 0.35 ? '120,210,255' : '255,120,90'},0.75)`; ctx.lineWidth = Math.max(1, cam.base * 1.6);
        ctx.beginPath();
        for (let i = 0; i <= n; i++) { const a = p.aim - arc / 2 + (arc * i) / n, [sx, sy] = cam.project(p.x + Math.cos(a) * R, p.y + Math.sin(a) * R, p.z + 12, this.ox, this.oy); i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); }
        ctx.stroke();
      }
      // 锁定框（导弹臂 / 齐射头）
      const locks = [];
      for (const h of HANDS) if (p.arms[h]?.locks?.length) locks.push(...p.arms[h].locks.map((e) => [e, '255,120,60']));
      if (p.paint) locks.push(...p.paint.locks.map((e) => [e, '255,200,60']));
      const cnt = new Map();
      for (const [e, col] of locks) {
        if (e.dead) continue; const n = (cnt.get(e) || 0) + 1; cnt.set(e, n);
        const [sx, sy] = cam.project(e.x, e.y, e.z + e.def.height * 0.5, this.ox, this.oy), s = (e.r + 3 + n * 2) * cam.zoom;
        ctx.strokeStyle = `rgba(${col},0.95)`; ctx.lineWidth = Math.max(1, cam.base);
        ctx.beginPath();
        for (const [ux, uy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ctx.moveTo(sx + ux * s, sy + uy * s * 0.7 - uy * s * 0.35); ctx.lineTo(sx + ux * s, sy + uy * s * 0.7); ctx.lineTo(sx + ux * s - ux * s * 0.4, sy + uy * s * 0.7); }
        ctx.stroke();
      }
    },
    /** 光束：外层光晕 + 白芯，按升温变粗；无人机激光 */
    drawBeams(game) {
      const ctx = this.ctx, cam = this.cam, p = game.player; if (!p || p.dead) return;
      ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      for (const h of HANDS) {
        const B = p.arms[h]?.beam; if (!B) continue;
        const [x0, y0] = cam.project(B.x0, B.y0, B.z0, this.ox, this.oy), [x1, y1] = cam.project(B.x1, B.y1, B.z1, this.ox, this.oy);
        const w = (B.w || 4) * cam.zoom * 0.5 * (0.6 + B.k * 0.7) * (0.85 + Math.random() * 0.3);
        ctx.strokeStyle = rgba(B.col, 0.35); ctx.lineWidth = w * 2.4; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.strokeStyle = rgba(B.col, 0.85); ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = Math.max(1, w * 0.35); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.fillStyle = rgba(B.col, 0.8); ctx.beginPath(); ctx.arc(x1, y1, w * 1.4, 0, TAU); ctx.fill();
      }
      for (const d of p.drones || []) if (d.beam > 0 && d.tx !== undefined) {
        const [x0, y0] = cam.project(d.x, d.y, d.z, this.ox, this.oy), [x1, y1] = cam.project(d.tx, d.ty, d.tz, this.ox, this.oy);
        ctx.strokeStyle = 'rgba(255,43,214,0.8)'; ctx.lineWidth = Math.max(1, cam.base * 1.2); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,230,250,0.9)'; ctx.lineWidth = Math.max(1, cam.base * 0.5); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    },
    drawDrone(d) {
      const D = this.game?.player?.droneSt;
      if (D) { this.drawStack(D, 0, d.x, d.y, d.z, d.a * 3, false); return; }
      const ctx = this.ctx, cam = this.cam, [x, y] = cam.project(d.x, d.y, d.z, this.ox, this.oy), s = 2.2 * cam.zoom;
      ctx.fillStyle = '#24252B'; ctx.beginPath(); ctx.moveTo(x, y - s * 1.2); ctx.lineTo(x + s * 1.6, y); ctx.lineTo(x, y + s * 0.8); ctx.lineTo(x - s * 1.6, y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#C8922E'; ctx.fillRect(x - s * 1.6, y - s * 0.2, s * 0.6, s * 0.4); ctx.fillRect(x + s, y - s * 0.2, s * 0.6, s * 0.4);
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,43,214,0.95)'; ctx.fillRect(Math.round(x - s * 0.4), Math.round(y - s * 0.4), Math.ceil(s * 0.8), Math.ceil(s * 0.8)); ctx.globalCompositeOperation = 'source-over';
    },
    // ---------------- 宝箱 ----------------
    drawChestGround(c, game) {
      const ctx = this.ctx, cam = this.cam, [sx, sy] = cam.project(c.x, c.y, 0.5, this.ox, this.oy), C = catalog.data.crate;
      if (c.state === 'incoming') { // 预警虚线圈 r30 + 由外向内收缩的填充 + 坠落阴影
        const k = Math.min(1, c.t / c.T), R = 30 * cam.zoom;
        ctx.setLineDash([4 * cam.base, 3 * cam.base]); ctx.strokeStyle = `rgba(255,194,74,${0.6 + 0.35 * Math.sin(c.t * 18)})`; ctx.lineWidth = Math.max(1, cam.base * 1.2);
        ctx.beginPath(); ctx.ellipse(sx, sy, R, R * cam.squash, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(255,194,74,0.18)'; ctx.beginPath(); ctx.ellipse(sx, sy, R * (1 - k), R * (1 - k) * cam.squash, 0, 0, TAU); ctx.fill();
        this.shadow(c.x, c.y, 0, c.z, 9);
        return;
      }
      if (c.opened) return;
      this.shadow(c.x, c.y, 0, 0, 9);
      if (c.dwell > 0) { // 驻留开启进度环（琥珀）
        const R = (C.openRadius * 0.6) * cam.zoom, k = c.dwell / C.openDwell;
        ctx.strokeStyle = 'rgba(255,194,74,0.25)'; ctx.lineWidth = Math.max(2, cam.base * 2); ctx.beginPath(); ctx.ellipse(sx, sy, R, R * cam.squash, 0, 0, TAU); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,194,74,0.95)'; ctx.beginPath(); ctx.ellipse(sx, sy, R, R * cam.squash, 0, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke();
      }
      const pulse = (Math.sin(game.time * 4) + 1) / 2, R = (12 + pulse * 6) * cam.zoom;
      ctx.strokeStyle = `rgba(255,194,74,${0.25 + pulse * 0.3})`; ctx.lineWidth = Math.max(1, cam.base);
      ctx.beginPath(); ctx.ellipse(sx, sy, R, R * cam.squash, 0, 0, TAU); ctx.stroke();
    },
    drawChest(c, game) {
      const A = assets.stacks, f = c.hp / c.maxHp;
      const st = c.opened ? A['loot:chest_open'] : (f > 0.66 ? A['loot:chest'] : f > 0.33 ? (A['loot:chest_crack66'] || A['loot:chest']) : (A['loot:chest_crack33'] || A['loot:chest'])); if (!st) return;
      const alpha = c.opened ? Math.max(0, 1 - Math.max(0, (c.openT || 0) - 4.5) / 1.5) : 1;
      this.drawStack(st, 0, c.x, c.y, c.z, c.ang, c.flash > 0, alpha);
      void game;
    },
    // ---------------- 地面零件 ----------------
    drawLootGround(l, game) {
      const ctx = this.ctx, cam = this.cam, T = tierOf(l.part), G = catalog.data.crate.groundDrops;
      const blink = l.t > l.life - G.blinkLast && Math.floor(l.t * 6) % 2 === 0; if (blink) return;
      const [sx, sy] = cam.project(l.x, l.y, (l.baseZ ?? l.z) + 0.5, this.ox, this.oy);
      const br = (Math.sin(game.time * TAU * 1.2) + 1) / 2, R = (T.groundRingRadius - 3 + br * 6) * cam.zoom * 0.7;
      const GR = assets.vfx.groundRing;
      if (GR?.img) { // vfx/rarity/ground_ring_strip.png（1px = 1 世界单位，按视角压扁）
        const row = Math.max(0, (GR.rows || []).indexOf(T.id)), fr = Math.floor(game.time * (assets.rarityFx?.groundRing?.fps || 9.6)) % GR.frames, an = assets.rarityFx?.groundRing?.anchor || [GR.frameW / 2, GR.frameH / 2];
        ctx.globalAlpha = l.removed ? 0.45 : 1; ctx.setTransform(cam.zoom, 0, 0, cam.zoom * cam.squash, Math.round(sx), Math.round(sy));
        ctx.drawImage(GR.img, fr * GR.frameW, row * GR.frameH, GR.frameW, GR.frameH, -an[0], -an[1], GR.frameW, GR.frameH);
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = rgba(T.color, l.removed ? 0.08 : 0.16); ctx.beginPath(); ctx.ellipse(sx, sy, R, R * cam.squash, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba(T.color, l.removed ? 0.45 : 0.85); ctx.lineWidth = Math.max(1, cam.base); ctx.beginPath(); ctx.ellipse(sx, sy, R, R * cam.squash, 0, 0, TAU); ctx.stroke();
      }
      if (game.nearLoot === l) { ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.setLineDash([3 * cam.base, 2 * cam.base]); ctx.beginPath(); ctx.ellipse(sx, sy, R + 4 * cam.zoom, (R + 4 * cam.zoom) * cam.squash, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
    },
    drawLoot(l, game) {
      const G = catalog.data.crate.groundDrops, T = tierOf(l.part);
      if (l.t > l.life - G.blinkLast && Math.floor(l.t * 6) % 2 === 0) return;
      const ctx = this.ctx, cam = this.cam, z = (l.rest ? (l.baseZ ?? l.z) + 4 + Math.sin(game.time * 2 + l.spin) * 2 : l.z + 2);
      // 品质光柱（稀有 40 / 史诗 64 / 传说 96）：vfx/rarity/beam_strip.png；悬浮光环 hover_halo_strip.png；掉落模块 props/drop_module
      const BM = assets.vfx.rarityBeam, HH = assets.vfx.hoverHalo, FX = assets.rarityFx || {};
      const row = (V) => Math.max(0, (V.rows || []).indexOf(T.id));
      if (!l.removed && l.rest && BM?.img && T.beamHeight > 0) {
        const [bx, by] = cam.project(l.x, l.y, (l.baseZ ?? l.z), this.ox, this.oy), fr = Math.floor(game.time * (FX.beam?.fps || 10)) % BM.frames, an = FX.beam?.anchor || [6, 103];
        ctx.globalCompositeOperation = 'lighter'; ctx.setTransform(cam.zoom, 0, 0, cam.zoom * cam.spacing, Math.round(bx), Math.round(by));
        ctx.drawImage(BM.img, fr * BM.frameW, row(BM) * BM.frameH, BM.frameW, BM.frameH, -an[0], -an[1], BM.frameW, BM.frameH);
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over';
      } else if (!l.removed && T.beamHeight > 0 && l.rest) {
        const [bx, by] = cam.project(l.x, l.y, z, this.ox, this.oy), [tx, ty] = cam.project(l.x, l.y, z + T.beamHeight, this.ox, this.oy), w = 3.2 * cam.zoom;
        const gr = ctx.createLinearGradient(bx, by, tx, ty); gr.addColorStop(0, rgba(T.color, 0.55)); gr.addColorStop(1, rgba(T.color, 0));
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = gr; ctx.fillRect(Math.round(bx - w), Math.min(by, ty), Math.round(w * 2), Math.abs(by - ty)); ctx.globalCompositeOperation = 'source-over';
      }
      if (!l.removed && T.id === 'legendary' && l.rest && Math.random() < 0.3) game.p({ type: 'spark', x: l.x + (Math.random() - 0.5) * 6, y: l.y + (Math.random() - 0.5) * 6, z: z + 4, vx: 0, vy: 0, vz: 60, life: 0.6, g: 0, col: 'gold' });
      if (HH?.img && !l.removed) {
        const [hx, hy] = cam.project(l.x, l.y, z + 2, this.ox, this.oy), fr = Math.floor(game.time * (FX.hoverHalo?.fps || 8)) % HH.frames, an = FX.hoverHalo?.anchor || [14, 14];
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.85; ctx.setTransform(cam.zoom * 0.6, 0, 0, cam.zoom * 0.6 * cam.squash, Math.round(hx), Math.round(hy));
        ctx.drawImage(HH.img, fr * HH.frameW, row(HH) * HH.frameH, HH.frameW, HH.frameH, -an[0], -an[1], HH.frameW, HH.frameH);
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      }
      const core = assets.stacks['loot:drop_' + T.id] || assets.stacks['loot:core_' + T.id];
      if (core) this.drawStack(core, 0, l.x, l.y, z, l.spin, false, l.removed ? 0.6 : 1);
      // 标签：近处显示全名 + 品质；远处只显示品质色点
      const p = game.player, d = Math.hypot(l.x - p.x, l.y - p.y);
      if (d < 140) {
        const [x, y] = cam.project(l.x, l.y, z + 12, this.ox, this.oy), fs = Math.round(5.5 * cam.base);
        const txt = l.removed ? `${l.part.name} · 已拆下` : `${l.part.name} · ${T.name}`;
        ctx.font = `bold ${fs}px "PingFang SC","Microsoft YaHei",monospace`; ctx.textAlign = 'center';
        const w = ctx.measureText(txt).width + fs;
        ctx.fillStyle = 'rgba(10,14,22,0.55)'; ctx.fillRect(Math.round(x - w / 2), Math.round(y - fs), Math.round(w), Math.round(fs * 1.35));
        ctx.fillStyle = l.removed ? 'rgba(200,206,214,0.85)' : T.color; ctx.fillText(txt, Math.round(x), Math.round(y));
      }
    },
    /** 屏幕边缘箭头：来袭空投（白色 4Hz + 倒计时）/ 已落地箱子（琥珀）/ 史诗以上零件（品质色），距离 d/8 米 */
    drawEdgeArrows(game) {
      const ctx = this.ctx, cam = this.cam, W = this.canvas.width, H = this.canvas.height, inset = 28 * cam.base / 2.2, p = game.player;
      const items = [];
      for (const c of game.chests) if (!c.opened) items.push([c.x, c.y, c.state === 'incoming' ? (Math.floor(game.time * 8) % 2 ? '#FFFFFF' : 'rgba(255,255,255,0.35)') : '#FFC24A', c.state === 'incoming' ? (c.T - c.t).toFixed(1) + 's' : null]);
      for (const l of game.loot) if (!l.removed && catalog.tierList.indexOf(l.part.rarity) >= 2) items.push([l.x, l.y, tierOf(l.part).color, null]);
      for (const [x, y, col, extra] of items) {
        const [sx, sy] = cam.project(x, y, 6, this.ox, this.oy);
        if (sx > inset && sx < W - inset && sy > inset && sy < H - inset) continue;
        const cx = W / 2, cy = H / 2, dx = sx - cx, dy = sy - cy, k = Math.min((W / 2 - inset) / Math.abs(dx || 1e-6), (H / 2 - inset) / Math.abs(dy || 1e-6));
        const ex = cx + dx * k, ey = cy + dy * k, a = Math.atan2(dy, dx), s = 9 * cam.base / 2.2 * 2;
        const ic = assets.hud?.icons?.edge_arrow_18;
        if (ic) { const ti = tintIcon(ic, col.startsWith('#') ? col : '#FFFFFF'), sc = s * 2 / ic.width; ctx.save(); ctx.translate(ex, ey); ctx.rotate(a); ctx.globalAlpha = col.startsWith('rgba') ? 0.45 : 1; ctx.drawImage(ti, -ic.width * sc / 2, -ic.height * sc / 2, ic.width * sc, ic.height * sc); ctx.restore(); ctx.globalAlpha = 1; }
        else {
        ctx.save(); ctx.translate(ex, ey); ctx.rotate(a);
        ctx.fillStyle = 'rgba(10,14,22,0.55)'; ctx.beginPath(); ctx.moveTo(s * 0.9, 0); ctx.lineTo(-s * 0.6, -s * 0.75); ctx.lineTo(-s * 0.6, s * 0.75); ctx.closePath(); ctx.fill();
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(s * 0.7, 0); ctx.lineTo(-s * 0.45, -s * 0.55); ctx.lineTo(-s * 0.45, s * 0.55); ctx.closePath(); ctx.fill();
        ctx.restore(); }
        const m = Math.round(Math.hypot(x - p.x, y - p.y) / 8) + 'm' + (extra ? ' ' + extra : '');
        const fs = Math.round(5 * cam.base); ctx.font = `bold ${fs}px monospace`; ctx.textAlign = 'center';
        const lx = ex - Math.cos(a) * s * 1.6, ly = ey - Math.sin(a) * s * 1.6 + fs * 0.35;
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(m, lx + 1, ly + 1); ctx.fillStyle = col; ctx.fillText(m, lx, ly);
      }
    },
    /** 敌机脚下：弱点标记金色菱形 / 麻痹蓝圈 */
    drawEnemyMarks(game) {
      const ctx = this.ctx, cam = this.cam;
      for (const e of game.enemies) {
        if (e.dead || e.state === 'drop') continue;
        const [sx, sy] = cam.project(e.x, e.y, 0.5, this.ox, this.oy), s = (e.r + 4) * cam.zoom;
        if (e.marked > 0) { ctx.strokeStyle = `rgba(255,200,60,${0.6 + 0.3 * Math.sin(game.time * 10)})`; ctx.lineWidth = Math.max(1, cam.base); ctx.beginPath(); ctx.moveTo(sx, sy - s * cam.squash); ctx.lineTo(sx + s, sy); ctx.lineTo(sx, sy + s * cam.squash); ctx.lineTo(sx - s, sy); ctx.closePath(); ctx.stroke(); }
        if (e.stun > 0) { ctx.strokeStyle = 'rgba(140,200,255,0.7)'; ctx.setLineDash([2 * cam.base, 2 * cam.base]); ctx.beginPath(); ctx.ellipse(sx, sy, s, s * cam.squash, game.time * 3, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
      }
    },
    drawV02Particle(p) {
      const ctx = this.ctx, cam = this.cam, k = p.t / p.life;
      switch (p.type) {
        case 'scan': { // 青色扫描扇面
          const R = p.r * Math.min(1, k * 1.6), n = 18;
          ctx.fillStyle = `rgba(62,242,255,${0.22 * (1 - k)})`; ctx.strokeStyle = `rgba(62,242,255,${0.8 * (1 - k)})`; ctx.lineWidth = Math.max(1, cam.base);
          ctx.beginPath(); const [cx, cy] = cam.project(p.x, p.y, 1, this.ox, this.oy); ctx.moveTo(cx, cy);
          for (let i = 0; i <= n; i++) { const a = p.ang - p.cone / 2 + (p.cone * i) / n, [sx, sy] = cam.project(p.x + Math.cos(a) * R, p.y + Math.sin(a) * R, 1, this.ox, this.oy); ctx.lineTo(sx, sy); }
          ctx.closePath(); ctx.fill(); ctx.stroke(); return true;
        }
        case 'slash': { // 刀光弧
          const n = 14, R = p.r, sweep = Math.min(1, k * 2.2), a0 = p.ang - p.arc / 2 * p.dir, a1 = a0 + p.arc * p.dir * sweep;
          ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
          for (const [w, al] of [[5, 0.35], [2.2, 0.9]]) {
            ctx.strokeStyle = w > 3 ? rgba(p.col || '#FF2BD6', al * (1 - k)) : `rgba(255,255,255,${al * (1 - k)})`; ctx.lineWidth = Math.max(1, w * cam.base * (p.stage >= 2 ? 1.4 : 1));
            ctx.beginPath();
            for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n), [sx, sy] = cam.project(p.x + Math.cos(a) * R, p.y + Math.sin(a) * R, p.z, this.ox, this.oy); i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); }
            ctx.stroke();
          }
          ctx.globalCompositeOperation = 'source-over'; return true;
        }
        case 'ghost': { // 冲刺残影
          const g = this.game; this.drawMech({ ...p, vx: 0, vy: 0, grounded: true, walk: 0 }, true, 0.35 * (1 - k), g.player); return true;
        }
        case 'shieldhit': {
          const [sx, sy] = cam.project(p.x, p.y, p.z, this.ox, this.oy), R = p.R * cam.zoom * (1 + k * 0.3);
          ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = `rgba(111,230,255,${0.9 * (1 - k)})`; ctx.lineWidth = Math.max(1, cam.base * 1.5);
          ctx.beginPath(); ctx.ellipse(sx, sy, R, R * 0.9, 0, 0, TAU); ctx.stroke(); ctx.globalCompositeOperation = 'source-over'; return true;
        }
        case 'dmg': {
          const [x, y] = cam.project(p.x, p.y, p.z, this.ox, this.oy), fs = Math.round((p.crit ? 7.5 : 5.5) * cam.base);
          ctx.font = `bold ${fs}px monospace`; ctx.textAlign = 'center';
          ctx.fillStyle = `rgba(0,0,0,${0.8 * (1 - k)})`; ctx.fillText(p.text, x + 1, y + 1);
          ctx.fillStyle = p.crit ? `rgba(255,150,40,${1 - k})` : `rgba(255,255,255,${0.9 * (1 - k)})`; ctx.fillText(p.text, x, y); return true;
        }
      }
      return false;
    },
  });
}
