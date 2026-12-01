// 数据驱动资产加载器：读取 assets/manifest.json → 加载美术 PNG 切片条 → 失败/缺失时回退程序化切片
import { MODELS, buildObstacle } from './procedural.js';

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
export const hexRgb = (h) => { const n = parseInt(String(h).slice(1), 16); return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`; };
