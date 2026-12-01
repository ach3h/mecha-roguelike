// v0.2 · 6 部件模块化机甲的程序化 Sprite-Stacking 模型库（美术 PNG 缺失时的高质量回退）
// 统一规范（与 ART_SPEC 一致）：+x = 部件正前方，+y = 机体右侧，第 0 层 = 最底层，切片像素 → 世界单位 ×0.5（scale 0.5）。
// 模型 key：<kind>:<style>:<variant>，如 legs:B:light / torso:A:heavy / head:C:emp / arm:B:laser / pack:A:jetpack / chest:supply
// 每个模型除切片外还给出挂点（世界单位，部件局部坐标）：legs.mountZ（髋高）· torso.attach.{head,left_arm,right_arm,backpack}
// · arm.muzzle（右手版本；左手渲染时 y 镜像）· pack.nozzles / pack.pod。美术交付同名 PNG + 同字段即可无缝替换。
import { buildStack } from './procedural.js';

export const STYLES = {
  A: { name: '重装工业', main: '#D9A22B', main2: '#B8841E', dark: '#2B2A26', steel: '#6E6C64', accent: '#E8501F', glow: '#FFB347', glass: '#FFD27A', trim: '#1A1916' },
  B: { name: '白蓝先锋', main: '#E6ECF4', main2: '#BFC9D8', dark: '#26324A', steel: '#6F7C93', accent: '#2F5FD0', glow: '#3EF2FF', glass: '#5FE8FF', trim: '#D63A3A' },
  C: { name: '黑金赛博', main: '#2A2A33', main2: '#1D1D25', dark: '#121218', steel: '#4A4656', accent: '#C9A23A', glow: '#FF2BD6', glass: '#FF6BE6', trim: '#7A1CFF' },
  X: { name: '拾荒改装', main: '#7C8468', main2: '#646B52', dark: '#33362C', steel: '#5D6152', accent: '#C8682A', glow: '#9BFF3A', glass: '#C6FF7A', trim: '#3B2A1E' },
};
const S5 = 0.5; // 像素 → 世界单位

const box = (x0, y0, x1, y1, z0, z1, c, o = {}) => ({ t: 'box', x0, y0, x1, y1, z0, z1, c, ...o });
const cyl = (cx, cy, r, z0, z1, c, o = {}) => ({ t: 'cyl', cx, cy, r, z0, z1, c, ...o });
const px = (x, y, z, c) => ({ t: 'px', x, y, z, c });
/** 关于中线 y=c 镜像一组图元（左右对称部件只写一侧） */
const mirror = (prims, c) => prims.map((p) => p.t === 'box' ? { ...p, y0: 2 * c - p.y1, y1: 2 * c - p.y0 } : p.t === 'cyl' ? { ...p, cy: 2 * c - p.cy } : { ...p, y: 2 * c - p.y });
const sym = (prims, c) => [...prims, ...mirror(prims, c)];

// ---------------- 脚 legs：48×48，4 帧迈步 ----------------
function legs(S, v) {
  const L = { light: 22, heavy: 20, digi: 23 }[v] || 22;
  const st = buildStack({ w: 48, h: 48, layers: L, frames: 4, gen: (f) => {
    const ph = (f / 4) * Math.PI * 2, sn = Math.sin(ph);
    const one = (a, lift, yA) => { // 一条腿（yA = 外侧起始行，向内 6 像素宽）
      const y0 = yA, y1 = yA + 5;
      if (v === 'heavy') return [
        box(15 + a, y0 - 2, 33 + a, y1 + 1, lift, 4 + lift, S.dark, { top: S.steel }),
        box(30 + a, y0 - 1, 34 + a, y1, lift, 3 + lift, S.accent),
        box(18 + (a >> 1), y0, 28 + (a >> 1), y1, 3, 12, S.main, { pattern: 'hazard' }),
        box(25 + (a >> 1), y0, 30 + (a >> 1), y1, 8, 13, S.steel, { top: S.main }),
        box(19, y0 + 1, 27, y1, 12, 16, S.steel),
      ];
      if (v === 'digi') return [ // 反关节猎手腿：细爪 + 前倾胫 + 后折大腿
        box(22 + a, y0 + 1, 36 + a, y1 - 1, lift, 2 + lift, S.dark, { top: S.steel }),
        box(34 + a, y0 + 1, 37 + a, y1 - 1, lift, 2 + lift, S.accent),
        box(17 + a, y0 + 2, 21 + a, y1 - 2, lift, 2 + lift, S.dark),
        box(22 + (a >> 1), y0 + 1, 26 + (a >> 1), y1 - 1, 2, 9, S.main),
        box(23 + (a >> 1), y0 + 2, 24 + (a >> 1), y1 - 2, 3, 8, S.glow, { noTop: true }),
        box(17 + (a >> 2), y0 + 1, 24 + (a >> 2), y1 - 1, 9, 13, S.steel, { top: S.accent }),
        box(21, y0 + 1, 28, y1, 13, 19, S.main, { pattern: 'panel' }),
      ];
      return [ // light 白蓝轻量双足
        box(18 + a, y0, 31 + a, y1, lift, 4 + lift, S.dark, { top: S.steel }),
        box(29 + a, y0 + 1, 32 + a, y1 - 1, lift, 3 + lift, S.accent),
        box(20 + (a >> 1), y0 + 1, 27 + (a >> 1), y1 - 1, 3, 12, S.main, { pattern: 'stripes' }),
        box(25 + (a >> 1), y0 + 1, 29 + (a >> 1), y1 - 1, 9, 13, S.accent, { top: S.glow }),
        box(20, y0 + 1, 26, y1, 12, 17, S.steel),
      ];
    };
    const a = Math.round(sn * (v === 'heavy' ? 4 : 5)), b = -a, la = sn > 0.35 ? 1 : 0, lb = sn < -0.35 ? 1 : 0;
    const hipZ0 = L - 6;
    return [
      ...one(a, la, 10), ...one(b, lb, 33),
      box(v === 'heavy' ? 14 : 16, v === 'heavy' ? 12 : 14, v === 'heavy' ? 34 : 32, v === 'heavy' ? 36 : 34, hipZ0, L - 1, S.main, { top: S.main2, pattern: 'panel', taper: 1 }),
      box(15, 20, 18, 28, hipZ0, L - 2, S.accent),                                         // 腰后推进口
      cyl(24, 24, 5, L - 3, L, S.steel, { top: S.dark }),                                    // 腰部转台
      px(31, 24, L - 2, S.glow),
    ];
  } });
  return { stack: st, mountZ: L * S5 };
}

// ---------------- 身体 torso：40×40×18 ----------------
function torso(S, v) {
  const N = v === 'heavy' ? 18 : 17;
  const st = buildStack({ w: 40, h: 40, layers: N, gen: () => {
    if (v === 'heavy') return [
      box(8, 9, 30, 31, 0, 14, S.main, { top: S.main2, pattern: 'panel', taper: 1 }),
      box(26, 13, 33, 27, 3, 12, S.dark, { top: S.steel }),
      box(29, 16, 33, 24, 8, 11, S.glass, { top: S.glass }),
      box(10, 6, 26, 12, 6, 16, S.steel, { top: S.main, pattern: 'hazard' }), box(10, 28, 26, 34, 6, 16, S.steel, { top: S.main, pattern: 'hazard' }),
      box(14, 16, 22, 24, 14, 18, S.dark, { top: S.steel }),
      px(20, 20, 17, S.glow), px(31, 12, 10, S.accent), px(31, 28, 10, S.accent),
    ];
    if (v === 'sleek') return [
      box(10, 12, 29, 28, 0, 12, S.main, { top: S.main2, pattern: 'panel', taper: 2 }),
      box(25, 15, 34, 25, 4, 11, S.dark, { top: S.accent }),
      box(31, 17, 35, 23, 7, 10, S.glass, { top: S.glass }),
      box(12, 8, 24, 13, 7, 13, S.dark, { top: S.accent }), box(12, 27, 24, 32, 7, 13, S.dark, { top: S.accent }),
      box(13, 19, 27, 21, 12, 14, S.glow, { noTop: false, top: S.glow }),
      box(8, 18, 12, 22, 9, 17, S.accent, { top: S.glow }),                               // 背鳍
    ];
    return [ // standard 先锋躯干
      box(9, 10, 30, 30, 0, 13, S.main, { top: S.main2, pattern: 'panel', taper: 1 }),
      box(25, 14, 33, 26, 4, 12, S.accent, { top: S.dark }),
      box(30, 16, 34, 24, 7, 11, S.glass, { top: S.glass }),
      box(11, 6, 24, 12, 6, 14, S.main, { top: S.accent, taper: 1 }), box(11, 28, 24, 34, 6, 14, S.main, { top: S.accent, taper: 1 }),
      box(16, 17, 24, 23, 13, 15, S.steel),
      px(27, 12, 10, S.trim), px(27, 27, 10, S.trim),
    ];
  } });
  const top = N * S5;
  return { stack: st, height: top, attach: { head: [v === 'heavy' ? 2 : 3, 0, top - (v === 'heavy' ? 1 : 1.5)], left_arm: [-1, -10, 3], right_arm: [-1, 10, 3], backpack: [-8, 0, 1] } };
}

// ---------------- 头 head：24×24×12（按技能分外形） ----------------
function head(S, v) {
  const st = buildStack({ w: 24, h: 24, layers: 12, gen: () => {
    const base = [box(6, 6, 17, 17, 0, 7, S.main, { top: S.main2, taper: 1 }), box(14, 8, 19, 15, 2, 6, S.dark, { top: S.dark }), box(17, 9, 19, 14, 3, 5, S.glass, { top: S.glass })];
    if (v === 'scan') return [...base, cyl(10, 11.5, 2.5, 7, 9, S.steel), box(8, 15, 9, 16, 6, 12, S.steel), px(8, 15, 11, S.glow), cyl(12, 11.5, 3, 9, 10, S.glow, { top: S.glow })];
    if (v === 'emp') return [...base, cyl(11.5, 11.5, 4.5, 6, 8, S.accent, { top: S.glow }), cyl(11.5, 11.5, 3, 8, 10, S.steel, { top: S.accent }), cyl(11.5, 11.5, 1.5, 10, 12, S.glow, { top: S.glow })];
    return [...base, box(13, 4, 15, 11, 6, 9, S.accent, { top: S.trim }), box(13, 12, 15, 19, 6, 9, S.accent, { top: S.trim }), box(9, 10, 14, 13, 7, 10, S.trim, { top: S.glow })]; // overdrive：V 字天线
  } });
  return { stack: st, height: 6 };
}

// ---------------- 手臂武器 arm：右手版本 48×24×12，枢轴 = 肩关节 (12,12) ----------------
function arm(S, v) {
  const P = 12; // 枢轴像素
  const prims = {
    autocannon: [box(6, 7, 18, 17, 2, 10, S.main, { top: S.main2, taper: 1 }), cyl(14, 12, 4, 2, 8, S.dark, { top: S.steel }), box(18, 9, 33, 15, 3, 8, S.dark, { top: S.steel }), box(32, 10, 41, 14, 4, 7, S.steel, { top: '#B8C0CC' }), box(40, 10, 42, 14, 4, 7, S.accent), box(8, 5, 16, 9, 8, 12, S.accent, { top: S.main })],
    shotgun:    [box(6, 6, 20, 18, 2, 10, S.main, { top: S.main2, taper: 1 }), box(18, 7, 33, 17, 2, 9, S.dark, { top: S.steel, pattern: 'stripes' }), box(32, 7, 36, 11, 4, 8, S.steel, { top: '#C8CED8' }), box(32, 13, 36, 17, 4, 8, S.steel, { top: '#C8CED8' }), box(24, 6, 28, 18, 8, 10, S.accent), box(8, 4, 17, 8, 8, 12, S.accent, { top: S.main })],
    laser:      [box(6, 8, 18, 16, 2, 10, S.main, { top: S.main2, taper: 1 }), box(18, 10, 40, 14, 4, 7, S.dark, { top: S.steel }), cyl(22, 12, 3.5, 3, 8, S.accent, { top: S.glow }), cyl(29, 12, 3.5, 3, 8, S.accent, { top: S.glow }), box(39, 10, 44, 14, 4, 7, S.glow, { top: S.glow }), box(8, 6, 16, 9, 8, 12, S.accent, { top: S.main })],
    missile:    [box(6, 7, 16, 17, 2, 9, S.main, { top: S.main2, taper: 1 }), box(14, 5, 31, 19, 3, 12, S.main2, { top: S.main, pattern: 'panel' }), ...[[7, 9], [15, 17]].flatMap(([a, b]) => [box(30, a, 32, b - 6 + 6 - 0, 4, 7, S.dark), box(30, a, 32, b, 8, 11, S.dark)]), px(31, 8, 5, S.trim), px(31, 16, 5, S.trim), px(31, 8, 9, S.trim), px(31, 16, 9, S.trim), box(16, 4, 26, 6, 11, 12, S.accent)],
    blade:      [box(6, 7, 18, 17, 2, 10, S.main, { top: S.main2, taper: 1 }), box(17, 9, 24, 15, 3, 8, S.dark, { top: S.accent }), box(23, 11, 46, 13, 4, 6, S.glow, { top: '#FFFFFF' }), box(23, 10, 42, 14, 5, 6, S.glow, { top: S.glow }), box(8, 5, 16, 9, 8, 12, S.accent, { top: S.main })],
  }[v] || [];
  const st = buildStack({ w: 48, h: 24, layers: 12, gen: () => prims });
  const tip = { autocannon: 42, shotgun: 36, laser: 44, missile: 32, blade: 46 }[v] || 40;
  st.pivot = [P, P];
  return { stack: st, muzzle: [(tip - P) * S5, 0, (v === 'missile' ? 9 : 5.5) * S5], reach: v === 'blade' ? 17 : 0 };
}

// ---------------- 背包 pack：32×32×20 ----------------
function pack(S, v) {
  const st = buildStack({ w: 32, h: 32, layers: 20, gen: () => {
    if (v === 'thruster') return [ // 高速冲刺：单只大喷口 + 两侧稳定翼
      box(12, 10, 24, 22, 2, 16, S.main, { top: S.main2, pattern: 'panel', taper: 1 }),
      cyl(9, 16, 5, 3, 13, S.dark, { top: S.steel }), cyl(7, 16, 3, 4, 12, S.accent, { top: S.glow }),
      box(14, 2, 22, 10, 9, 12, S.accent, { top: S.main }), box(14, 22, 22, 30, 9, 12, S.accent, { top: S.main }),
      box(16, 1, 19, 4, 9, 15, S.glow, { top: S.glow }), box(16, 28, 19, 31, 9, 15, S.glow, { top: S.glow }),
    ];
    if (v === 'shoulder_pod') return [ // 自动肩载副武器：背箱 + 顶部双管微型炮塔
      box(11, 9, 25, 23, 2, 13, S.main2, { top: S.main, pattern: 'panel' }),
      box(9, 12, 12, 20, 3, 9, S.dark),
      cyl(18, 16, 5, 13, 16, S.steel, { top: S.dark }),
      box(18, 12, 30, 14, 15, 18, S.dark, { top: S.steel }), box(18, 18, 30, 20, 15, 18, S.dark, { top: S.steel }),
      box(28, 12, 31, 14, 15, 18, S.glow, { top: S.glow }), box(28, 18, 31, 20, 15, 18, S.glow, { top: S.glow }),
      px(16, 16, 18, S.accent),
    ];
    return [ // jetpack 喷射跳跃：双喷口
      box(12, 8, 25, 24, 2, 16, S.main, { top: S.main2, pattern: 'stripes', taper: 1 }),
      cyl(10, 11, 3.5, 2, 13, S.dark, { top: S.steel }), cyl(10, 21, 3.5, 2, 13, S.dark, { top: S.steel }),
      cyl(9, 11, 2, 0, 3, S.accent, { top: S.glow }), cyl(9, 21, 2, 0, 3, S.accent, { top: S.glow }),
      box(15, 14, 20, 18, 16, 20, S.steel, { top: S.accent }),
    ];
  } });
  return { stack: st, nozzles: v === 'jetpack' ? [[-3, -2.5, 1], [-3, 2.5, 1]] : v === 'thruster' ? [[-4, 0, 3]] : [[-3, 0, 2]], pod: v === 'shoulder_pod' ? [7, 0, 8.5] : null };
}

// ---------------- 补给宝箱 chest：32×24×18 ----------------
function chest(variant = 'supply') {
  const st = buildStack({ w: 32, h: 24, layers: 18, gen: () => [
    box(1, 1, 30, 22, 0, 12, '#3E4A3A', { top: '#5A6B52', pattern: 'xcrate' }),
    box(0, 0, 31, 23, 0, 2, '#2A2F28'),
    box(0, 0, 31, 23, 10, 13, '#E8B21C', { top: '#FFD24A', pattern: 'hazard' }),
    box(3, 3, 28, 20, 13, 15, '#4A5846', { top: '#6E8064' }),
    box(13, 9, 18, 14, 15, 18, '#FFD24A', { top: '#FFF2A8' }),
    box(-1, 9, 2, 14, 4, 9, '#9AA2AE'), box(29, 9, 32, 14, 4, 9, '#9AA2AE'),
    px(15, 11, 17, '#FFFFFF'),
  ] });
  return { stack: st, variant };
}

/** 生成某个模型 key 的切片 + 挂点元数据；未知 key 返回 null */
export function buildPartModel(key) {
  const [kind, style = 'B', variant = ''] = key.split(':');
  const S = STYLES[style] || STYLES.B;
  switch (kind) {
    case 'legs': return legs(S, variant || 'light');
    case 'torso': return torso(S, variant || 'standard');
    case 'head': return head(S, variant || 'scan');
    case 'arm': return arm(S, variant || 'autocannon');
    case 'pack': return pack(S, variant || 'jetpack');
    case 'chest': return chest(style);
    default: return null;
  }
}
