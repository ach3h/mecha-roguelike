// 数据驱动资产加载器：读取 assets/manifest.json → 加载美术 PNG 切片条 → 失败/缺失时回退程序化切片
import { MODELS, buildObstacle } from './procedural.js';
import { buildPartModel } from './partmodels.js';

export const assets = { stacks: {}, obstacleSpecs: {}, report: [], manifest: null, skin: null, skins: [], vfx: { palette: null } };

/** 某皮肤下某部件的 stack 名（皮肤没有提供时回退到基础 stack） */
export function skinKey(skin, name) { const k = `skin:${skin}:${name}`; return assets.stacks[k] ? k : name; }

const DEFAULT_MANIFEST = { version: 1, stacks: {}, obstacles: {} }; // 极端情况下（file:// 无法 fetch）也能跑

function loadImage(src) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('image load failed: ' + src));
    im.src = src;
  });
}

function makeFlash(canvas) {
  const f = document.createElement('canvas');
  f.width = canvas.width; f.height = canvas.height;
  const c = f.getContext('2d');
  c.drawImage(canvas, 0, 0);
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, f.width, f.height);
  return f;
}

/** 把任意布局的 PNG 切片条规范化为内部格式：横向 = 层（第 0 列为最底层），纵向 = 帧 */
export function normalizeStrip(img, def) {
  const W = def.sliceWidth, H = def.sliceHeight, N = def.sliceCount, F = def.frames || 1;
  const vertical = def.layout === 'vertical';
  const topDown = def.order === 'top-down';
  const cv = document.createElement('canvas');
  cv.width = W * N; cv.height = H * F;
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  for (let f = 0; f < F; f++) for (let i = 0; i < N; i++) {
    const li = topDown ? N - 1 - i : i;               // 源图中的切片序号
    const sx = vertical ? f * W : li * W;
    const sy = vertical ? li * H : f * H;
    ctx.drawImage(img, sx, sy, W, H, i * W, f * H, W, H);
  }
  return cv;
}

/** 攻击前摇预警色：保留细节、叠一层危险红（ART_SPEC：#FF3B3B） */
function makeTint(canvas, color, alpha) {
  const f = document.createElement('canvas');
  f.width = canvas.width; f.height = canvas.height;
  const c = f.getContext('2d');
  c.drawImage(canvas, 0, 0);
  c.globalCompositeOperation = 'source-atop';
  c.globalAlpha = alpha; c.fillStyle = color;
  c.fillRect(0, 0, f.width, f.height);
  return f;
}

function finalize(stack, def = {}, source) {
  stack.flash = makeFlash(stack.canvas);
  stack.warn = stack.warn || makeTint(stack.canvas, '#ff3b3b', 0.6);   // 攻击前摇（有 telegraphSrc 时用美术切片）
  stack.hitRed = makeTint(stack.canvas, '#ff3b3b', 0.8);                 // 受击：纯白之后补 1 帧红
  stack.scale = def.scale ?? 1;                          // 世界单位 / 切片像素
  stack.layerH = def.layerHeight ?? stack.layerH ?? 1;   // 每层世界高度
  stack.facing = ((def.facingDeg ?? 0) * Math.PI) / 180;  // 美术图朝向（0 = 朝右 +x）
  stack.pivot = def.pivot || [stack.w / 2, stack.h / 2];
  stack.mountZ = def.mountZ ?? 0;
  stack.muzzles = def.muzzles || [];
  stack.source = source;
  return stack;
}

export async function loadAssets(manifestUrl = 'assets/manifest.json', { forceProcedural = false, skin = null } = {}) {
  let manifest = DEFAULT_MANIFEST;
  try {
    const r = await fetch(manifestUrl, { cache: 'no-cache' });
    if (r.ok) manifest = await r.json();
  } catch (e) { /* file:// 等环境：使用内置默认 */ }
  assets.manifest = manifest;
  const base = manifestUrl.replace(/[^/]*$/, '');
  const loadStack = async (key, def, fallbackName) => {
    if (def.src && !forceProcedural) {
      try {
        const img = await loadImage(base + def.src);
        const canvas = normalizeStrip(img, def);
        let warn = null;
        if (def.telegraphSrc) {
          try { warn = normalizeStrip(await loadImage(base + def.telegraphSrc), def); assets.report.push(`${key}: PNG telegraph ${def.telegraphSrc}`); }
          catch (e) { console.warn('[assets] telegraph PNG 加载失败，改用红色叠色：', key); }
        }
        assets.stacks[key] = finalize({ w: def.sliceWidth, h: def.sliceHeight, count: def.sliceCount, frames: def.frames || 1, canvas, warn }, def, 'png:' + def.src);
        assets.report.push(`${key}: PNG ${def.src}`);
        return true;
      } catch (e) { console.warn('[assets] PNG 加载失败，回退程序化：', key, e.message); }
    }
    if (!fallbackName) return false;
    const gen = MODELS[def.procedural || fallbackName];
    if (!gen) { console.warn('[assets] 无可用资产：', key); return false; }
    assets.stacks[key] = finalize(gen(), def, 'procedural');
    assets.report.push(`${key}: procedural` + (def.expectedSrc ? ` (等待美术 ${def.expectedSrc})` : ''));
    return true;
  };
  const names = new Set([...Object.keys(MODELS), ...Object.keys(manifest.stacks || {})]);
  await Promise.all([...names].map((name) => loadStack(name, (manifest.stacks || {})[name] || {}, name)));
  // 机体皮肤：全部预加载为 skin:<id>:<部件>，游戏内可一键热切换（无需重载页面）
  const skins = manifest.skins || {};
  assets.skins = Object.keys(skins);
  await Promise.all(Object.entries(skins).flatMap(([id, sk]) => Object.entries(sk.stacks || {}).map(([name, def]) => loadStack(`skin:${id}:${name}`, { ...((manifest.stacks || {})[name] || {}), ...def }, null))));
  assets.skin = skin && skins[skin] ? skin : (skins[manifest.defaultSkin] ? manifest.defaultSkin : (assets.skins[0] || null));
  // 障碍物：美术可为每种类型提供切片条（拉伸到实例 w×d，层数按 layerHeight 映射到 h）；vertical = 南北向版本（d > w 时选用）
  const loadObstacle = async (key, def) => {
    try {
      const img = await loadImage(base + def.src);
      assets.obstacleSpecs[key] = finalize({ w: def.sliceWidth, h: def.sliceHeight, count: def.sliceCount, frames: 1, canvas: normalizeStrip(img, def) }, def, 'png:' + def.src);
      assets.report.push(`obstacle ${key}: PNG ${def.src}`);
    } catch (e) { console.warn('[assets] 障碍物 PNG 加载失败，回退程序化：', key); }
  };
  const obs = [];
  for (const [type, def] of Object.entries(manifest.obstacles || {})) {
    if (!def.src || forceProcedural) continue;
    obs.push(loadObstacle(type, def));
    if (def.vertical?.src) obs.push(loadObstacle(type + ':v', { ...def, ...def.vertical }));
  }
  await Promise.all(obs);
  // v0.2 · 6 部件美术切片（manifest.parts[catalogId]，ART_SPEC §9 / parts_standard.json；emissive_mask 供品质着色）
  const P = manifest.parts || {}, partJobs = [];
  assets.standard = P._standard || null;
  const loadMask = async (src, def) => { if (!src) return null; try { return normalizeStrip(await loadImage(base + src), def); } catch (e) { console.warn('[assets] emissive mask 加载失败：', src); return null; } };
  for (const [id, def] of Object.entries(P)) {
    if (id.startsWith('_') || typeof def !== 'object') continue;
    partJobs.push((async () => {
      let st = null;
      if (def.src && !forceProcedural) {
        try {
          const img = await loadImage(base + def.src);
          st = finalize({ w: def.sliceWidth, h: def.sliceHeight, count: def.sliceCount, frames: def.frames || 1, canvas: normalizeStrip(img, def) }, def, 'png:' + def.src);
          st.mask = await loadMask(def.emissiveMask, def);
          assets.report.push(`part ${id}: PNG ${def.src}${st.mask ? ' + emissive' : ''}`);
        } catch (e) { console.warn('[assets] 部件 PNG 加载失败，回退程序化：', id); st = null; }
      }
      if (!st) { st = proceduralPart(id, def); assets.report.push(`part ${id}: procedural`); }
      st.def = def; st.partId = id; st.artId = id;
      assets.stacks['part:' + id] = st;
      const D = def.droneStack;
      if (D?.src && !forceProcedural) {
        try { const dst = finalize({ w: D.sliceWidth, h: D.sliceHeight, count: D.sliceCount, frames: 1, canvas: normalizeStrip(await loadImage(base + D.src), D) }, D, 'png:' + D.src); dst.mask = await loadMask(D.emissiveMask, D); assets.stacks['drone:' + id] = dst; assets.report.push(`drone ${id}: PNG ${D.src}`); }
        catch (e) { console.warn('[assets] 无人机 PNG 加载失败：', id); }
      }
    })());
  }
  const L = manifest.loot || {};
  for (const [key, def] of Object.entries(L)) {
    if (key.startsWith('_') || typeof def !== 'object') continue;
    partJobs.push((async () => {
      if (def.src && !forceProcedural) {
        try { const img = await loadImage(base + def.src); assets.stacks['loot:' + key] = finalize({ w: def.sliceWidth, h: def.sliceHeight, count: def.sliceCount, frames: 1, canvas: normalizeStrip(img, def) }, def, 'png:' + def.src); assets.report.push(`loot ${key}: PNG ${def.src}`); return; }
        catch (e) { console.warn('[assets] 宝箱/核心 PNG 加载失败，回退程序化：', key); }
      }
      const m = buildPartModel(def.procedural || 'chest:supply');
      assets.stacks['loot:' + key] = finalize(m.stack, { scale: key.startsWith('core') ? 0.3 : 0.5 }, 'procedural');
      assets.report.push(`loot ${key}: procedural`);
    })());
  }
  if (L.qualities && !forceProcedural) partJobs.push((async () => { try { const r = await fetch(base + L.qualities, { cache: 'no-cache' }); if (r.ok) { assets.qualities = (await r.json()).qualities; assets.report.push(`loot qualities: ${L.qualities}`); } } catch (e) { /* 用 catalog 颜色 */ } })());
  // HUD 图标（hud/icons/*.png，白剪影运行时着色）+ 品质特效条（vfx/rarity）
  assets.hud = { icons: {} };
  for (const [k, src] of Object.entries(manifest.hud?.icons || {})) if (!forceProcedural) partJobs.push(loadImage(base + src).then((im) => { assets.hud.icons[k] = im; }, () => console.warn('[assets] HUD 图标加载失败：', k)));
  if (manifest.hud?.cdSweep?.src && !forceProcedural) partJobs.push(loadImage(base + manifest.hud.cdSweep.src).then((im) => { assets.hud.cdSweep = { ...manifest.hud.cdSweep, img: im }; }, () => {}));
  const V2 = manifest.vfx || {};
  if (V2.rarityFx && !forceProcedural) partJobs.push(fetch(base + V2.rarityFx, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) assets.rarityFx = j; }, () => {}));
  for (const k of ['rarityBeam', 'groundRing', 'hoverHalo']) if (V2[k]?.src && !forceProcedural) partJobs.push(loadImage(base + V2[k].src).then((im) => { assets.vfx[k] = { ...V2[k], img: im }; assets.report.push(`vfx ${k}: PNG ${V2[k].src}`); }, () => console.warn('[assets] 品质特效加载失败：', k)));
  await Promise.all(partJobs);
  if (Object.keys(assets.hud.icons).length) assets.report.push(`hud icons: ${Object.keys(assets.hud.icons).length} PNG`);
  for (const k of ['chest', 'chest_open']) if (!assets.stacks['loot:' + k]) assets.stacks['loot:' + k] = finalize(buildPartModel('chest:supply').stack, { scale: 0.5 }, 'procedural');
  // 特效条 + 配色（vfx_palette.json）
  const V = manifest.vfx || {};
  if (V.palette) { try { const r = await fetch(base + V.palette, { cache: 'no-cache' }); if (r.ok) { assets.vfx.palette = await r.json(); assets.report.push(`vfx palette: ${V.palette}`); } } catch (e) { console.warn('[assets] vfx palette 读取失败'); } }
  await Promise.all(['jet', 'ring', 'muzzle'].map(async (k) => {
    const d = V[k]; if (!d?.src || forceProcedural) return;
    try { assets.vfx[k] = { ...d, img: await loadImage(base + d.src) }; assets.report.push(`vfx ${k}: PNG ${d.src}`); } catch (e) { console.warn('[assets] vfx 加载失败：', k); }
  }));
  return assets;
}

const obstacleCache = new Map();
/** 取某个障碍物实例的切片栈（PNG 优先，否则按尺寸程序化生成并缓存） */
export function obstacleStack(type, w, d, h) {
  const key = `${type}:${w}:${d}:${h}`;
  if (obstacleCache.has(key)) return obstacleCache.get(key);
  let st;
  const art = (d > w && assets.obstacleSpecs[type + ':v']) || assets.obstacleSpecs[type];
  if (art) {
    // 美术切片条：按 (w/sliceWidth, d/sliceHeight) 拉伸；层数按 layerHeight 映射到 h（pillar_tall 0.5 → 128 层画满）
    const lh = art.layerH || 1, n = Math.max(1, Math.round(h / lh));
    const map = []; for (let z = 0; z < n; z++) map.push(Math.min(art.count - 1, Math.floor((z / n) * art.count)));
    st = { ...art, count: n, layerMap: map, sx: w / art.w, sy: d / art.h, layerH: lh, scale: 1 };
  } else {
    st = finalize(buildObstacle(type, w, d, h), {}, 'procedural');
  }
  obstacleCache.set(key, st);
  return st;
}

/** 调试/给美术：把程序化切片导出为 PNG dataURL（横向切片条，bottom-up） */
export function exportProcedural(name) {
  const st = MODELS[name]?.();
  return st ? { name, sliceWidth: st.w, sliceHeight: st.h, sliceCount: st.count, frames: st.frames, dataURL: st.canvas.toDataURL('image/png') } : null;
}

/** 当前皮肤的 VFX 配色行（A/B/C）与配色 */
export function vfxRow(skin) { return assets.manifest?.skins?.[skin]?.vfxRow || 'B'; }
export function playerPalette(skin) { return assets.vfx.palette?.player?.[vfxRow(skin)] || null; }
/** 白色剪影图标按颜色着色（缓存） */
const tintCache = new Map();
export function tintIcon(img, color) {
  if (!img) return null; const k = img.src + color; if (tintCache.has(k)) return tintCache.get(k);
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d');
  x.drawImage(img, 0, 0); x.globalCompositeOperation = 'multiply'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'destination-in'; x.drawImage(img, 0, 0);
  tintCache.set(k, c); return c;
}
export const hexRgb = (h) => { const n = parseInt(String(h).slice(1), 16); return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`; };

const PROC_KIND = { legs: { A: 'legs:A:heavy', B: 'legs:B:light', C: 'legs:C:digi', N: 'legs:X:light' }, torso: { A: 'torso:A:heavy', B: 'torso:B:standard', C: 'torso:C:sleek', N: 'torso:X:standard' },
  head: { A: 'head:A:emp', B: 'head:B:scan', C: 'head:C:overdrive', N: 'head:X:scan' }, backpack: { A: 'pack:A:jetpack', B: 'pack:B:thruster', C: 'pack:C:thruster', N: 'pack:X:shoulder_pod' }, arm: { A: 'arm:A:shotgun', B: 'arm:B:autocannon', C: 'arm:C:laser', N: 'arm:X:autocannon' } };
/** 程序化兜底：按槽位 / 风格取 partmodels.js 模型，居中放进该槽位的标准画布（PNG 缺失时也能拼装出整机） */
function proceduralPart(id, def) {
  const m = buildPartModel(def.procedural || PROC_KIND[def.slot]?.[def.archetype] || 'torso:B:standard') || buildPartModel('torso:B:standard');
  const src = m.stack, W = def.sliceWidth || src.w, H = def.sliceHeight || src.h, piv = def.pivot || [W / 2, H / 2], sp = src.pivot || [src.w / 2, src.h / 2];
  const F = src.frames || 1, cv = document.createElement('canvas'); cv.width = W * src.count; cv.height = H * F;
  const c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
  for (let f = 0; f < F; f++) for (let i = 0; i < src.count; i++) { c.save(); c.beginPath(); c.rect(i * W, f * H, W, H); c.clip(); c.drawImage(src.canvas, i * src.w, f * src.h, src.w, src.h, i * W + piv[0] - sp[0], f * H + piv[1] - sp[1], src.w, src.h); c.restore(); }
  return finalize({ w: W, h: H, count: src.count, frames: F, canvas: cv }, { scale: 0.5, pivot: piv }, 'procedural');
}
/** catalog 零件 id → 美术 stack */
export function partArt(partId) { return assets.stacks['part:' + partId] || null; }
const variantCache = new Map();
/** emissive_mask 按品质着色：精良以上把发光材质像素染成品质色（common 原样） */
export function partVariant(st, rarity, color) {
  if (!st?.mask || !rarity || rarity === 'common') return st;
  const k = st.partId + ':' + rarity; if (variantCache.has(k)) return variantCache.get(k);
  const tint = document.createElement('canvas'); tint.width = st.mask.width; tint.height = st.mask.height;
  const t = tint.getContext('2d'); t.drawImage(st.mask, 0, 0); t.globalCompositeOperation = 'source-in'; t.fillStyle = color; t.fillRect(0, 0, tint.width, tint.height);
  const cv = document.createElement('canvas'); cv.width = st.canvas.width; cv.height = st.canvas.height;
  const c = cv.getContext('2d'); c.drawImage(st.canvas, 0, 0); c.globalAlpha = rarity === 'legendary' ? 0.85 : 0.7; c.globalCompositeOperation = 'source-atop'; c.drawImage(tint, 0, 0);
  const v = { ...st, canvas: cv, flash: makeFlash(cv), hitRed: makeTint(cv, '#ff3b3b', 0.8), rarity };
  variantCache.set(k, v); return v;
}
/** 上身合成（ART_SPEC §9.1 compose）：返回部件画布左上角相对合成 pivot(32,32) 的偏移 dx/dy（左手为镜像前局部坐标）+ 层偏移 L0 */
export function partPlacement(slot, st, torsoSt) {
  const S = assets.standard?.sockets || { shoulderR: [26, 35, 8], shoulderL: [26, 13, 8], head: [27, 24, 14], back: [13, 24, 5] };
  const K = torsoSt?.def?.sockets || S, pl = st?.def?.pivotLayer ?? 0;
  switch (slot) {
    case 'torso': return { dx: -24, dy: -24, L0: 0 };
    case 'head': return { dx: K.head[0] - 32, dy: K.head[1] - 32, L0: K.head[2] };
    case 'backpack': return { dx: K.back[0] - 44, dy: K.back[1] - 40, L0: K.back[2] - pl };
    case 'right_arm': return { dx: K.shoulderR[0] - 32, dy: K.shoulderR[1] - 36, L0: K.shoulderR[2] - pl, sh: [K.shoulderR[0] - 32, K.shoulderR[1] - 32] };
    case 'left_arm': return { dx: K.shoulderL[0] - 32, dy: 12 - K.shoulderL[1], L0: K.shoulderL[2] - pl, mirror: true, sh: [K.shoulderL[0] - 32, K.shoulderL[1] - 32] };
    default: return { dx: -(st?.pivot?.[0] ?? 24), dy: -(st?.pivot?.[1] ?? 24), L0: 0 };
  }
}
/** 枪口 / 推进口（世界单位，相对上身 pivot 与 legs.mountZ）——ART_SPEC §9.1 muzzleWorld */
export function armMuzzleLocal(hand, st, torsoSt) {
  const S = assets.standard?.sockets || { shoulderR: [26, 35, 8], shoulderL: [26, 13, 8] }, K = torsoSt?.def?.sockets || S;
  const m = st?.def?.muzzlePx || [28, 15.5, 4], pl = st?.def?.pivotLayer ?? 6, s = hand === 'left_arm' ? K.shoulderL : K.shoulderR;
  const ay = hand === 'left_arm' ? 23 - m[1] : m[1];
  return [(s[0] + m[0] - 32) * 0.5, (s[1] + ay - 36) * 0.5, (s[2] - pl + m[2]) * 0.5];
}
export function packPointsLocal(st, torsoSt) {
  const S = assets.standard?.sockets || { back: [13, 24, 5] }, b = (torsoSt?.def?.sockets || S).back, pl = st?.def?.pivotLayer ?? 0;
  return (st?.def?.thrustersPx || [[10, 16, 3]]).map((t) => [(t[0] + b[0] - 44) * 0.5, (t[1] + b[1] - 40) * 0.5, (b[2] - pl + t[2]) * 0.5]);
}
