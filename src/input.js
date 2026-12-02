// 键鼠 + 触屏双摇杆输入。所有方向都在屏幕空间，由相机换算到世界。
// v0.2：LMB = 左手 / RMB = 右手（联动模式 LMB 双手远程）· Space 跳 · Shift 背包 · E 头部技能（按住/松开）· F/G 换装 · Z/X 旋转 · 滚轮切换拾取目标
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set(); this.pressed = new Set(); this.released = new Set();
    this.mouse = { x: 0, y: 0, down: false, l: false, r: false, lp: false, rp: false, seen: false };
    this.touch = { move: [0, 0], aim: [0, 0], aimOn: false, aimMag: 0, jump: false, larm: false, rarm: false, skill: false };
    this.wheel = 0;
    this.touchMode = false;
    this.onAnyInput = null;
    addEventListener('keydown', (e) => {
      if (e.target && e.target.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'tab'].includes(k)) e.preventDefault();
      if (!this.keys.has(k)) this.pressed.add(k);
      this.keys.add(k); this.onAnyInput?.();
    });
    addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); this.keys.delete(k); this.released.add(k); if (k === 'shift') this.keys.delete('shift'); });
    addEventListener('blur', () => { for (const k of this.keys) this.released.add(k); this.keys.clear(); this.mouse.down = this.mouse.l = this.mouse.r = false; });
    canvas.addEventListener('mousemove', (e) => this.setMouse(e));
    canvas.addEventListener('mousedown', (e) => {
      this.setMouse(e); this.onAnyInput?.();
      if (e.button === 0) { this.mouse.l = this.mouse.down = true; this.mouse.lp = true; }
      if (e.button === 2) { this.mouse.r = true; this.mouse.rp = true; }
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.l = this.mouse.down = false; if (e.button === 2) this.mouse.r = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    this.bindTouch();
  }
  setMouse(e) { const r = this.canvas.getBoundingClientRect(); this.mouse.x = ((e.clientX - r.left) / r.width) * this.canvas.width; this.mouse.y = ((e.clientY - r.top) / r.height) * this.canvas.height; this.mouse.seen = true; }
  take(k) { if (this.pressed.has(k)) { this.pressed.delete(k); return true; } return false; }
  takeUp(k) { if (this.released.has(k)) { this.released.delete(k); return true; } return false; }
  takeWheel() { const w = this.wheel; this.wheel = 0; return w; }
  endFrame() { this.pressed.clear(); this.released.clear(); this.mouse.lp = this.mouse.rp = false; }
  /** 开箱暂停进出时清掉滞留的移动 / 开火 / 触屏状态，避免恢复首帧继续冲或开枪 */
  clearGameplay() {
    const keep = new Set(['m', 'p']);
    for (const k of [...this.keys]) { if (!keep.has(k)) { this.keys.delete(k); this.released.add(k); } }
    for (const k of [...this.pressed]) if (!keep.has(k)) this.pressed.delete(k);
    this.mouse.down = this.mouse.l = this.mouse.r = this.mouse.lp = this.mouse.rp = false;
    this.touch = { move: [0, 0], aim: [0, 0], aimOn: false, aimMag: 0, jump: false, larm: false, rarm: false, skill: false };
    this.wheel = 0;
    for (const id of ['stickL', 'stickR']) {
      const el = document.getElementById(id); if (!el) continue;
      el.classList.remove('active', 'firing'); el.style.setProperty('--mag', '0');
      const knob = el.querySelector('.knob'), dir = el.querySelector('.dir');
      if (knob) knob.style.transform = ''; if (dir) dir.style.opacity = '0';
    }
    for (const id of ['btnJump', 'btnSlam', 'btnPack', 'btnSkill', 'btnLArm', 'btnRArm']) document.getElementById(id)?.classList.remove('on');
  }
  moveVec() {
    let x = 0, y = 0;
    if (this.keys.has('a') || this.keys.has('arrowleft')) x -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) x += 1;
    if (this.keys.has('w') || this.keys.has('arrowup')) y -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) y += 1;
    x += this.touch.move[0]; y += this.touch.move[1];
    const l = Math.hypot(x, y); return l > 1 ? [x / l, y / l] : [x, y];
  }
  bindTouch() {
    // 全局防误触：禁双指缩放 / 双击放大 / 页面滚动 / 长按菜单（iOS Safari 需要 gesture* 与 non-passive touchmove）
    const block = (e) => { if (e.cancelable) e.preventDefault(); };
    document.addEventListener('touchmove', block, { passive: false });
    document.addEventListener('gesturestart', block); document.addEventListener('gesturechange', block); document.addEventListener('gestureend', block);
    document.addEventListener('dblclick', block); document.addEventListener('contextmenu', block);
    let lastTouchEnd = 0;
    document.addEventListener('touchend', (e) => { const now = Date.now(); if (now - lastTouchEnd < 320 && e.cancelable) e.preventDefault(); lastTouchEnd = now; }, { passive: false });

    // 虚拟摇杆：每个摇杆独立追踪自己的 pointerId（多点触控互不干扰）
    const stick = (el, onMove) => {
      if (!el) return;
      const knob = el.querySelector('.knob'), dir = el.querySelector('.dir'); let id = null, cx = 0, cy = 0;
      const R = () => el.getBoundingClientRect().width * 0.4;
      const upd = (e) => {
        let dx = e.clientX - cx, dy = e.clientY - cy; const r = R(), l = Math.hypot(dx, dy);
        if (l > r) { dx *= r / l; dy *= r / l; }
        const m = Math.min(1, l / r);
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        if (dir) { dir.style.opacity = m > 0.2 ? String(0.4 + m * 0.6) : '0'; dir.style.setProperty('--ang', `${Math.atan2(dy, dx).toFixed(3)}rad`); }
        el.style.setProperty('--mag', m.toFixed(2));
        onMove(dx / r, dy / r, true);
      };
      el.addEventListener('pointerdown', (e) => {
        if (id !== null) return; e.preventDefault(); id = e.pointerId; el.setPointerCapture(id); el.classList.add('active');
        const b = el.getBoundingClientRect(); cx = b.left + b.width / 2; cy = b.top + b.height / 2; upd(e); this.onAnyInput?.();
      });
      el.addEventListener('pointermove', (e) => { if (e.pointerId === id) upd(e); });
      const end = (e) => { if (e.pointerId !== id) return; id = null; knob.style.transform = ''; if (dir) dir.style.opacity = '0'; el.style.setProperty('--mag', '0'); el.classList.remove('active'); onMove(0, 0, false); };
      el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
    };
    stick(document.getElementById('stickL'), (x, y) => { this.touch.move = [x, y]; });
    stick(document.getElementById('stickR'), (x, y, on) => {
      const m = Math.hypot(x, y);
      this.touch.aim = [x, y]; this.touch.aimMag = on ? m : 0; this.touch.aimOn = on && m > 0.22;
      document.getElementById('stickR')?.classList.toggle('firing', on && m > 0.5);
    });
    // 按钮：同样按 pointerId 追踪，按住期间手指滑出按钮也不会误松开
    const btn = (id, down, up) => {
      const el = document.getElementById(id); if (!el) return;
      let pid = null;
      el.addEventListener('pointerdown', (e) => { if (pid !== null) return; e.preventDefault(); e.stopPropagation(); pid = e.pointerId; try { el.setPointerCapture(pid); } catch (_) { /* ignore */ } el.classList.add('on'); down(); this.onAnyInput?.(); });
      const u = (e) => { if (e.pointerId !== pid) return; pid = null; el.classList.remove('on'); up?.(); };
      el.addEventListener('pointerup', u); el.addEventListener('pointercancel', u); el.addEventListener('lostpointercapture', u);
      el.addEventListener('click', (e) => e.preventDefault());
    };
    btn('btnJump', () => { this.touch.jump = true; this.pressed.add(' '); }, () => { this.touch.jump = false; this.released.add(' '); });
    btn('btnSlam', () => this.pressed.add('c'));
    btn('btnPack', () => this.pressed.add('shift'));
    btn('btnSkill', () => { this.touch.skill = true; this.pressed.add('e'); }, () => { this.touch.skill = false; this.released.add('e'); });
    btn('btnLArm', () => { this.touch.larm = true; }, () => { this.touch.larm = false; });
    btn('btnRArm', () => { this.touch.rarm = true; }, () => { this.touch.rarm = false; });
    btn('btnSwapL', () => this.pressed.add('g'));
    btn('btnSwapR', () => this.pressed.add('f'));
    btn('btnSwap', () => this.pressed.add('f'));
    btn('btnView', () => this.pressed.add('v'));
    btn('btnMech', () => this.pressed.add('n'));
    btn('btnRotL', () => this.pressed.add('z'));
    btn('btnRotR', () => this.pressed.add('x'));
    btn('btnLink', () => this.pressed.add('l'));
  }
  jumpHeld() { return this.keys.has(' ') || this.touch.jump; }
  skillHeld() { return this.keys.has('e') || this.keys.has('q') || this.touch.skill; }
}
