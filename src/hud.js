// DOM HUD：血量 / 喷射能量 / 波次 / 击杀 / 连击 / 视角按钮 / 静音 / 触屏开关 / 阵亡重开
import { VIEWS } from './config.js';
const $ = (id) => document.getElementById(id);

export class Hud {
  constructor({ sfx, input }) {
    this.sfx = sfx; this.input = input; this.game = null; this.cache = {};
    this.viewBtns = VIEWS.map((v, i) => {
      const b = document.createElement('button'); b.className = 'viewbtn'; b.innerHTML = `${i + 1}<span class="vn"> · ${v.name.split(' ')[0]}</span>`; b.title = v.name;
      b.addEventListener('click', (e) => { e.stopPropagation(); this.game?.cam.setView(i); b.blur(); });
      $('views').appendChild(b); return b;
    });
    $('btnCycle').addEventListener('click', () => { this.game?.cam.cycle(); $('btnCycle').blur(); });
    $('btnMute').addEventListener('click', () => { this.toggleMute(); $('btnMute').blur(); });
    $('btnTouch').addEventListener('click', () => { this.setTouch(!input.touchMode); $('btnTouch').blur(); });
    $('btnRestart').addEventListener('click', () => this.game?.reset());
    $('btnSkin').addEventListener('click', () => { this.game?.cycleSkin(); $('btnSkin').blur(); });
    $('btnRotL2').addEventListener('click', () => this.input.pressed.add('q'));
    $('btnRotR2').addEventListener('click', () => this.input.pressed.add('e'));
    $('btnHelp').addEventListener('click', () => { $('help').classList.toggle('hidden'); $('btnHelp').blur(); });
    try { if (localStorage.getItem('mecha.muted') === '1') this.toggleMute(true); } catch (e) { /* ignore */ }
  }
  setTouch(on) { this.input.touchMode = on; document.body.classList.toggle('touch', on); $('btnTouch').classList.toggle('on', on); }
  toggleMute(force) {
    const m = force ?? !this.sfx.muted; this.sfx.setMuted(m);
    $('btnMute').textContent = m ? '🔇 静音' : '🔊 音效'; $('btnMute').classList.toggle('on', m);
    try { localStorage.setItem('mecha.muted', m ? '1' : '0'); } catch (e) { /* ignore */ }
  }
  /** 只在值变化时写 DOM；prop 可为 'textContent' 或 'style.width' 这类样式路径 */
  set(id, v, prop = 'textContent') {
    if (this.cache[id + prop] === v) return;
    this.cache[id + prop] = v;
    if (prop.startsWith('style.')) $(id).style[prop.slice(6)] = v; else $(id)[prop] = v;
  }
  update(g) {
    const p = g.player;
    this.set('hpFill', `${Math.max(0, (p.hp / p.maxHp) * 100).toFixed(1)}%`, 'style.width');
    this.set('hpText', `${Math.ceil(p.hp)}`);
    this.set('enFill', `${Math.max(0, (p.energy / 100) * 100).toFixed(1)}%`, 'style.width');
    this.set('wave', `${g.wave}`); this.set('kills', `${g.kills}`); this.set('score', `${g.score}`);
    this.set('combo', g.combo >= 2 ? `${g.combo}x COMBO` : '');
    const canSlam = g.canDive();
    this.set('alt', p.z > 1 ? `ALT ${Math.round(p.z)}${canSlam && !this.input.touchMode ? ' · C' : ''}` : '');
    if (this._slam !== canSlam) { this._slam = canSlam; $('btnSlam').classList.toggle('ready', canSlam); }
    const sk = g.skin && window.MECHA?.assets?.manifest?.skins?.[g.skin];
    const tag = sk ? sk.name.split(' ')[0] : 'M';
    this.set('mechTag', tag); this.set('btnSkin', `🤖 MECH ${tag}`);
    this.viewBtns.forEach((b, i) => { const on = g.cam.viewIndex === i; if (b._on !== on) { b._on = on; b.classList.toggle('on', on); } });
    this.set('viewName', g.cam.view.name);
  }
  banner(t) { const b = $('banner'); b.textContent = t; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }
  slamFlash() { const v = $('flash'); v.classList.remove('go'); void v.offsetWidth; v.classList.add('go'); }
  hurt() { const v = $('vignette'); v.classList.remove('hit'); void v.offsetWidth; v.classList.add('hit'); }
  gameOver(on, g) {
    $('over').classList.toggle('hidden', !on);
    if (on && g) $('overStats').textContent = `波次 ${g.wave} · 击杀 ${g.kills} · 最高连击 ${g.bestCombo} · 得分 ${g.score}`;
  }
}
