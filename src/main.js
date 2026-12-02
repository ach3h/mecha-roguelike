// 入口：加载资产 → 创建游戏 → 自适应低分辨率画布 → 主循环
import { loadAssets, assets, exportProcedural, obstacleStack } from './assets.js';
import { Game } from './game.js';
import { Renderer } from './renderer.js';
import { Input } from './input.js';
import { Sfx } from './audio.js';
import { Hud } from './hud.js';
import { loadCatalog, catalog } from './parts.js';

const qs = new URLSearchParams(location.search);
const canvas = document.getElementById('view');

async function boot() {
  let savedSkin = null; try { savedSkin = localStorage.getItem('mecha.skin'); } catch (e) { /* ignore */ }
  // 策划零件表（docs/parts_catalog.json，失败时内置兜底）与美术资产并行加载
  await Promise.all([
    loadCatalog(qs.get('catalog') || 'docs/parts_catalog.json'),
    loadAssets(qs.get('manifest') || 'assets/manifest.json', { forceProcedural: qs.get('procedural') === '1', skin: qs.get('skin') || savedSkin }),
  ]);
  let savedLoadout = null; try { savedLoadout = localStorage.getItem('mecha.loadout'); } catch (e) { /* ignore */ }
  const loadout = (qs.get('loadout') || savedLoadout || 'B').toUpperCase();
  const sfx = new Sfx(), input = new Input(canvas), hud = new Hud({ sfx, input });
  input.onAnyInput = () => sfx.unlock();
  const game = new Game({ input, sfx, hud, seed: +(qs.get('seed') || 7), loadout, debug: qs.get('debug') === '1', crateFirst: qs.get('crateFirst') ? +qs.get('crateFirst') : null });
  const renderer = new Renderer(canvas, game.world);
  game.renderer = renderer; hud.game = game;
  const touchCapable = 'ontouchstart' in window || matchMedia('(pointer: coarse)').matches;
  hud.setTouch(qs.get('touch') === '1' || (qs.get('touch') !== '0' && touchCapable));
  game.cam.setView(qs.get('view') ? +qs.get('view') - 1 : 1);   // 默认 2 = 斜 45° Isometric
  game.cam.snapView?.();

  // 内部分辨率：短边约 320 像素，最近邻放大 → 像素风 + 手机也流畅
  let pxScale = 1;
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const cw = window.innerWidth, ch = window.innerHeight;
    const target = +(qs.get('res') || 340);
    pxScale = Math.max(1, Math.round((Math.min(cw, ch) * dpr) / target));
    const W = Math.max(160, Math.round((cw * dpr) / pxScale)), H = Math.max(120, Math.round((ch * dpr) / pxScale));
    renderer.resize(W, H); game.cam.resize(W, H);
  };
  addEventListener('resize', resize); resize();
  document.getElementById('loading').classList.add('hidden');

  let last = performance.now(), fpsT = 0, frames = 0, fps = 60;
  const fpsEl = document.getElementById('fps');
  const frame = (now) => {
    if (game._resumeClock) { last = now; game._resumeClock = false; } // 从开箱选择 / P 暂停恢复时丢掉这一帧的跨度，避免 dt 跳变
    const dt = Math.max(0, Math.min(1 / 30, (now - last) / 1000)); last = now; // rAF 时间戳可能早于 boot 时刻 → 防负 dt
    if (input.take('p') && !game.chestSelect) { game.paused = !game.paused; hud.pause?.(game.paused); if (!game.paused) game._resumeClock = true; }
    if (!game.paused) game.update(dt); else input.endFrame();
    renderer.render(game, dt);
    hud.update(game, dt);
    frames++; fpsT += dt; if (fpsT > 0.5) { fps = frames / fpsT; frames = 0; fpsT = 0; fpsEl.textContent = `${fps.toFixed(0)} fps · ${canvas.width}×${canvas.height}`; }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  // 调试 / 自动化接口
  window.MECHA = { game, renderer, assets, catalog, exportProcedural, obstacleStack, setView: (i) => game.cam.setView(i), get fps() { return fps; } };
}
boot().catch((e) => { console.error(e); document.getElementById('loading').textContent = '加载失败：' + e.message; });
