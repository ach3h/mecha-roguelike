// 程序化像素风 Sprite-Stacking 切片生成器（美术 PNG 缺失时的高质量回退）
// 所有模型朝向 +x（图像右侧 = 机头/炮口方向），切片中心为旋转枢轴，第 0 层 = 最底层。
export const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const mul = (c, k) => [Math.min(255, c[0] * k) | 0, Math.min(255, c[1] * k) | 0, Math.min(255, c[2] * k) | 0];

function inPrim(p, x, y, z) {
  if (z < p.z0 || z >= p.z1) return false;
  const t = p.z1 - p.z0 > 1 ? (z - p.z0) / (p.z1 - p.z0 - 1) : 0;
  if (p.t === 'box') {
    const s = (p.taper || 0) * t;
    return x >= p.x0 + s && x <= p.x1 - s && y >= p.y0 + s && y <= p.y1 - s;
  }
  if (p.t === 'cyl') {
    const r = p.r + ((p.r1 ?? p.r) - p.r) * t;
    const dx = x + 0.5 - p.cx, dy = y + 0.5 - p.cy;
    return dx * dx + dy * dy <= r * r;
  }
  if (p.t === 'px') return z === p.z && x === p.x && y === p.y;
  return false;
}

function bbox(p, w, h) {
  let x0, y0, x1, y1;
  if (p.t === 'box') { x0 = p.x0; y0 = p.y0; x1 = p.x1; y1 = p.y1; }
  else if (p.t === 'cyl') { const r = Math.max(p.r, p.r1 ?? p.r) + 1; x0 = p.cx - r; x1 = p.cx + r; y0 = p.cy - r; y1 = p.cy + r; }
  else { x0 = x1 = p.x; y0 = y1 = p.y; }
  return [Math.max(0, Math.floor(x0)), Math.max(0, Math.floor(y0)), Math.min(w - 1, Math.ceil(x1)), Math.min(h - 1, Math.ceil(y1))];
}

function shadePrim(p, x, y, z, N) {
  let c = p._c;
  const isTop = z === p.z1 - 1;
  if (p.t === 'px') return c;
  if (isTop && !p.noTop) c = p._top;
  else c = mul(c, 0.64 + 0.36 * ((z - p.z0 + 1) / (p.z1 - p.z0)));
  // 图案
  switch (p.pattern) {
    case 'stripes': if (!isTop && ((z - p.z0) % 4 === 3)) c = mul(c, 0.72); break;
    case 'corrug': if (!isTop && (x + y) % 3 === 0) c = mul(c, 0.8); if (isTop && (x % 6 === 0)) c = mul(c, 0.85); break;
    case 'bags': if ((z - p.z0) % 5 === 4 || ((x + ((z / 5) | 0) * 3) % 7 === 0)) c = mul(c, 0.78); break;
    case 'xcrate': {
      const w = p.x1 - p.x0, d = p.y1 - p.y0;
      if (isTop) { const u = (x - p.x0) / w, v = (y - p.y0) / d; if (Math.abs(u - v) < 0.07 || Math.abs(u + v - 1) < 0.07 || u < 0.08 || u > 0.92 || v < 0.08 || v > 0.92) c = mul(c, 0.7); }
      else if ((z - p.z0) % 7 === 0 || (z - p.z0) % 7 === 6) c = mul(c, 0.78);
      break;
    }
    case 'hazard': if (isTop || z >= p.z1 - 4) { if (((x + y + z) >> 2) % 2 === 0) c = hex('#e8b21c'); else c = hex('#2a2a2e'); } else if ((z - p.z0) % 8 === 7) c = mul(c, 0.82); break;
    case 'panel': if (isTop && ((x - p.x0) % 6 === 0 || (y - p.y0) % 6 === 0)) c = mul(c, 0.82); break;
  }
  return c;
}

/** 生成切片：返回 {w,h,count,frames,canvas}，canvas 横向排列切片，纵向排列帧 */
export function buildStack({ w, h, layers, frames = 1, gen }) {
  const cv = document.createElement('canvas');
  cv.width = w * layers; cv.height = h * frames;
  const ctx = cv.getContext('2d');
  for (let f = 0; f < frames; f++) {
    const prims = gen(f).filter(Boolean).map((p) => ({ ...p, _c: hex(p.c), _top: p.top ? hex(p.top) : mul(hex(p.c), 1.22), _bb: bbox(p, w, h) }));
    for (let z = 0; z < layers; z++) {
      const img = ctx.createImageData(w, h);
      const d = img.data, filled = new Uint8Array(w * h);
      for (const p of prims) {
        if (p.t === 'px' ? z !== p.z : (z < p.z0 || z >= p.z1)) continue;
        const [bx0, by0, bx1, by1] = p._bb;   // 包围盒裁剪：只遍历图元覆盖的像素（6 部件程序化切片可在启动时批量生成）
        for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
          if (!inPrim(p, x, y, z)) continue;
          const c = shadePrim(p, x, y, z, layers);
          const i = (y * w + x) * 4;
          d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; filled[y * w + x] = 1;
        }
      }
      // 内描边：轮廓像素压暗，增强像素画边缘
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (!filled[y * w + x]) continue;
        const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1 || !filled[y * w + x - 1] || !filled[y * w + x + 1] || !filled[(y - 1) * w + x] || !filled[(y + 1) * w + x];
        if (edge) { const i = (y * w + x) * 4; d[i] *= 0.62; d[i + 1] *= 0.62; d[i + 2] *= 0.66; }
      }
      ctx.putImageData(img, z * w, f * h);
    }
  }
  return { w, h, count: layers, frames, canvas: cv, layerH: 1 };
}

// ---------- 模型定义 ----------
const STEEL = '#5b6472', DARK = '#2e333d', BLUE = '#3d86c6', ORANGE = '#e8862a', GLASS = '#7ff0ff';

export const MODELS = {
  // 玩家下半身：4 帧迈步
  player_legs: () => buildStack({ w: 28, h: 28, layers: 11, frames: 4, gen: (f) => {
    const ph = (f / 4) * Math.PI * 2, a = Math.round(Math.sin(ph) * 4), b = -a;
    const la = Math.sin(ph) > 0.3 ? 1 : 0, lb = Math.sin(ph) < -0.3 ? 1 : 0;
    return [
      { t: 'box', x0: 9 + a, y0: 3, x1: 19 + a, y1: 8, z0: la, z1: 3 + la, c: DARK, top: '#454c58' },          // 左脚
      { t: 'box', x0: 9 + b, y0: 19, x1: 19 + b, y1: 24, z0: lb, z1: 3 + lb, c: DARK, top: '#454c58' },        // 右脚
      { t: 'box', x0: 11 + (a >> 1), y0: 4, x1: 16 + (a >> 1), y1: 7, z0: 3, z1: 8, c: STEEL },                // 左小腿
      { t: 'box', x0: 11 + (b >> 1), y0: 20, x1: 16 + (b >> 1), y1: 23, z0: 3, z1: 8, c: STEEL },
      { t: 'box', x0: 14 + (a >> 1), y0: 3, x1: 17 + (a >> 1), y1: 8, z0: 5, z1: 7, c: ORANGE },               // 膝甲
      { t: 'box', x0: 14 + (b >> 1), y0: 19, x1: 17 + (b >> 1), y1: 24, z0: 5, z1: 7, c: ORANGE },
      { t: 'box', x0: 9, y0: 7, x1: 18, y1: 20, z0: 7, z1: 11, c: '#4a5260', pattern: 'panel' },               // 髋部
      { t: 'cyl', cx: 14, cy: 14, r: 3, z0: 9, z1: 11, c: '#8c96a6' },
    ];
  } }),
  // 玩家上半身：躯干 + 双臂机炮 + 背部推进器
  player_torso: () => buildStack({ w: 34, h: 34, layers: 13, gen: () => [
    { t: 'box', x0: 3, y0: 11, x1: 8, y1: 22, z0: 1, z1: 10, c: '#6a6f7a', pattern: 'stripes' },              // 背包推进器
    { t: 'box', x0: 2, y0: 12, x1: 3, y1: 14, z0: 2, z1: 6, c: '#d24a2a' }, { t: 'box', x0: 2, y0: 19, x1: 3, y1: 21, z0: 2, z1: 6, c: '#d24a2a' },
    { t: 'box', x0: 8, y0: 9, x1: 22, y1: 24, z0: 0, z1: 9, c: BLUE, top: '#69b4ee', pattern: 'panel', taper: 1 }, // 躯干
    { t: 'box', x0: 18, y0: 13, x1: 23, y1: 20, z0: 4, z1: 8, c: '#2b6a8f', top: GLASS },                    // 驾驶舱玻璃
    { t: 'box', x0: 8, y0: 4, x1: 19, y1: 10, z0: 3, z1: 11, c: ORANGE, top: '#ffb15a', taper: 1 },           // 肩甲
    { t: 'box', x0: 8, y0: 23, x1: 19, y1: 29, z0: 3, z1: 11, c: ORANGE, top: '#ffb15a', taper: 1 },
    { t: 'box', x0: 13, y0: 5, x1: 31, y1: 8, z0: 1, z1: 5, c: DARK, top: '#59606c' },                       // 左臂炮
    { t: 'box', x0: 13, y0: 25, x1: 31, y1: 28, z0: 1, z1: 5, c: DARK, top: '#59606c' },
    { t: 'box', x0: 30, y0: 5, x1: 32, y1: 8, z0: 1, z1: 5, c: '#b8c0cc' }, { t: 'box', x0: 30, y0: 25, x1: 32, y1: 28, z0: 1, z1: 5, c: '#b8c0cc' },
    { t: 'box', x0: 16, y0: 4, x1: 19, y1: 9, z0: 0, z1: 3, c: '#3a404a' }, { t: 'box', x0: 16, y0: 24, x1: 19, y1: 29, z0: 0, z1: 3, c: '#3a404a' },
    { t: 'box', x0: 10, y0: 15, x1: 11, y1: 16, z0: 9, z1: 13, c: '#aab2c0' },                               // 天线
    { t: 'px', x: 10, y: 15, z: 12, c: '#ff4040' },
  ] }),
  // Ripper 近战突进型（ART_SPEC §3：24×24×16，锈红/焦褐/骨白钳刃，酸性黄绿 #9BFF3A 眼与关节）
  ripper: () => buildStack({ w: 24, h: 24, layers: 16, gen: () => [
    { t: 'box', x0: 4, y0: 3, x1: 7, y1: 6, z0: 0, z1: 5, c: '#4A2A22' }, { t: 'box', x0: 4, y0: 17, x1: 7, y1: 20, z0: 0, z1: 5, c: '#4A2A22' },
    { t: 'box', x0: 13, y0: 2, x1: 16, y1: 5, z0: 0, z1: 5, c: '#4A2A22' }, { t: 'box', x0: 13, y0: 18, x1: 16, y1: 21, z0: 0, z1: 5, c: '#4A2A22' },
    { t: 'box', x0: 3, y0: 6, x1: 17, y1: 17, z0: 4, z1: 11, c: '#B8402F', top: '#D8604A', pattern: 'panel', taper: 1 },
    { t: 'box', x0: 15, y0: 8, x1: 20, y1: 15, z0: 5, z1: 11, c: '#8E3224', top: '#C25040' },
    { t: 'box', x0: 17, y0: 3, x1: 23, y1: 6, z0: 3, z1: 7, c: '#D8CFC0', top: '#F2EADC' }, { t: 'box', x0: 17, y0: 17, x1: 23, y1: 20, z0: 3, z1: 7, c: '#D8CFC0', top: '#F2EADC' },
    { t: 'box', x0: 21, y0: 6, x1: 23, y1: 7, z0: 3, z1: 5, c: '#D8CFC0' }, { t: 'box', x0: 21, y0: 16, x1: 23, y1: 17, z0: 3, z1: 5, c: '#D8CFC0' },
    { t: 'box', x0: 19, y0: 9, x1: 20, y1: 10, z0: 8, z1: 11, c: '#5FA022', top: '#9BFF3A' }, { t: 'box', x0: 19, y0: 13, x1: 20, y1: 14, z0: 8, z1: 11, c: '#5FA022', top: '#9BFF3A' },
    { t: 'cyl', cx: 6.5, cy: 11.5, r: 1.8, r1: 0.6, z0: 11, z1: 16, c: '#D8CFC0' }, { t: 'cyl', cx: 10.5, cy: 11.5, r: 1.6, r1: 0.6, z0: 11, z1: 15, c: '#D8CFC0' },
    { t: 'px', x: 5, y: 4, z: 4, c: '#9BFF3A' }, { t: 'px', x: 5, y: 19, z: 4, c: '#9BFF3A' }, { t: 'px', x: 14, y: 3, z: 4, c: '#9BFF3A' }, { t: 'px', x: 14, y: 20, z: 4, c: '#9BFF3A' },
  ] }),
  // Bastion 远程射击型（ART_SPEC §3：底座 32×32×10 + 炮塔 32×32×18，mount_z 10，军绿/橄榄暗/锈橙炮口）
  bastion_base: () => buildStack({ w: 32, h: 32, layers: 10, gen: () => [
    { t: 'box', x0: 3, y0: 3, x1: 9, y1: 9, z0: 0, z1: 3, c: '#2E3320', top: '#4A5232' }, { t: 'box', x0: 3, y0: 23, x1: 9, y1: 29, z0: 0, z1: 3, c: '#2E3320', top: '#4A5232' },
    { t: 'box', x0: 24, y0: 13, x1: 30, y1: 19, z0: 0, z1: 3, c: '#2E3320', top: '#4A5232' },
    { t: 'box', x0: 6, y0: 6, x1: 12, y1: 12, z0: 2, z1: 6, c: '#3B4428', taper: 1 }, { t: 'box', x0: 6, y0: 20, x1: 12, y1: 26, z0: 2, z1: 6, c: '#3B4428', taper: 1 },
    { t: 'box', x0: 20, y0: 13, x1: 26, y1: 19, z0: 2, z1: 6, c: '#3B4428', taper: 1 },
    { t: 'cyl', cx: 16, cy: 16, r: 9.5, z0: 5, z1: 10, c: '#5F6B3A', top: '#7C8a4E', pattern: 'stripes' },
  ] }),
  bastion_turret: () => buildStack({ w: 32, h: 32, layers: 18, gen: () => [
    { t: 'box', x0: 3, y0: 11, x1: 8, y1: 21, z0: 1, z1: 9, c: '#2E3320', top: '#4A5232', pattern: 'stripes' },
    { t: 'box', x0: 7, y0: 8, x1: 22, y1: 24, z0: 0, z1: 13, c: '#5F6B3A', top: '#7C8A4E', pattern: 'panel', taper: 1 },
    { t: 'box', x0: 18, y0: 12, x1: 31, y1: 15, z0: 8, z1: 11, c: '#252A1A', top: '#4A5232' }, { t: 'box', x0: 18, y0: 17, x1: 31, y1: 20, z0: 8, z1: 11, c: '#252A1A', top: '#4A5232' },
    { t: 'box', x0: 28, y0: 12, x1: 31, y1: 15, z0: 8, z1: 11, c: '#B0662E', top: '#D8843E' }, { t: 'box', x0: 28, y0: 17, x1: 31, y1: 20, z0: 8, z1: 11, c: '#B0662E', top: '#D8843E' },
    { t: 'box', x0: 17, y0: 15, x1: 20, y1: 17, z0: 11, z1: 15, c: '#5FA022', top: '#9BFF3A' },
    { t: 'cyl', cx: 12.5, cy: 16, r: 3.5, z0: 13, z1: 18, c: '#4A5232', top: '#6B7a44' },
  ] }),
  heavy_legs: () => buildStack({ w: 36, h: 36, layers: 13, frames: 4, gen: (f) => {
    const ph = (f / 4) * Math.PI * 2, a = Math.round(Math.sin(ph) * 3), b = -a;
    return [
      { t: 'box', x0: 9 + a, y0: 3, x1: 25 + a, y1: 11, z0: 0, z1: 4, c: '#3a3d33', top: '#5a5e4c' },
      { t: 'box', x0: 9 + b, y0: 25, x1: 25 + b, y1: 33, z0: 0, z1: 4, c: '#3a3d33', top: '#5a5e4c' },
      { t: 'box', x0: 12 + (a >> 1), y0: 4, x1: 21 + (a >> 1), y1: 10, z0: 4, z1: 10, c: '#6b6f52', pattern: 'stripes' },
      { t: 'box', x0: 12 + (b >> 1), y0: 26, x1: 21 + (b >> 1), y1: 32, z0: 4, z1: 10, c: '#6b6f52', pattern: 'stripes' },
      { t: 'box', x0: 10, y0: 9, x1: 25, y1: 27, z0: 9, z1: 13, c: '#555a44', pattern: 'panel' },
    ];
  } }),
  heavy_torso: () => buildStack({ w: 42, h: 42, layers: 16, gen: () => [
    { t: 'box', x0: 8, y0: 9, x1: 30, y1: 33, z0: 0, z1: 12, c: '#7a2e26', top: '#b4473a', pattern: 'panel', taper: 1 },
    { t: 'box', x0: 26, y0: 14, x1: 33, y1: 28, z0: 2, z1: 11, c: '#5b2019', top: '#8e3a2e' },                // 前装甲板
    { t: 'box', x0: 28, y0: 18, x1: 31, y1: 24, z0: 8, z1: 10, c: '#1c1c1c', top: '#ffd23f' },               // 观察缝
    { t: 'box', x0: 6, y0: 2, x1: 24, y1: 10, z0: 2, z1: 14, c: '#3f4330', top: '#6b7150', pattern: 'stripes' }, // 肩部火箭巢
    { t: 'box', x0: 6, y0: 32, x1: 24, y1: 40, z0: 2, z1: 14, c: '#3f4330', top: '#6b7150', pattern: 'stripes' },
    { t: 'box', x0: 18, y0: 3, x1: 40, y1: 8, z0: 4, z1: 9, c: DARK, top: '#5e6470' },                       // 重炮
    { t: 'box', x0: 18, y0: 34, x1: 40, y1: 39, z0: 4, z1: 9, c: DARK, top: '#5e6470' },
    { t: 'box', x0: 3, y0: 14, x1: 9, y1: 28, z0: 3, z1: 13, c: '#4b4e44', pattern: 'stripes' },
    { t: 'cyl', cx: 17, cy: 21, r: 4, z0: 12, z1: 16, c: '#8c3a2f', top: '#d06a4a' },
  ] }),
};

// 障碍物切片：按实际 w×d×h 生成；相同的中段层复用同一切片以节省内存
export function buildObstacle(type, w, d, h) {
  const spec = {
    sandbag: { c: '#a8925f', top: '#c9b27a', pattern: 'bags', inset: 1 },
    crate: { c: '#7a5a34', top: '#a57a45', pattern: 'xcrate', inset: 0 },
    container: { c: ['#2f6f8f', '#9a3b2b', '#3f7a3a', '#a7782a'][(w * 7 + d * 3) % 4], top: null, pattern: 'corrug', inset: 0 },
    pillar: { c: '#6d6f74', top: '#8a8c92', pattern: 'hazard', inset: 0 },
    wall: { c: '#5d636b', top: '#7b828b', pattern: 'hazard', inset: 0 },
  }[type];
  // 只生成 bottom / 若干中段 / 顶部 少量特征层，再映射到 h 层
  const keyZ = (z) => {
    if (z >= h - 4) return z - h + 40;            // 顶部 4 层独立（36..39）
    if (type === 'sandbag' || type === 'crate') return (z % 7) + 1;
    return 1 + (z % 8);
  };
  const N = 40;
  const base = buildStack({ w, h: d, layers: N, gen: () => [
    { t: 'box', x0: spec.inset, y0: spec.inset, x1: w - 1 - spec.inset, y1: d - 1 - spec.inset, z0: 0, z1: N, c: spec.c, top: spec.top || undefined, pattern: spec.pattern, taper: 0 },
  ] });
  // 中段层用 z0=0..; 为让 'hazard/stripes' 模式在缩短后仍合理，直接映射层号
  const layers = [];
  for (let z = 0; z < h; z++) layers.push(Math.min(N - 1, Math.max(0, keyZ(z))));
  return { w, h: d, count: h, frames: 1, canvas: base.canvas, layerH: 1, layerMap: layers };
}
