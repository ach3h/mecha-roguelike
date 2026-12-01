// 纯 Web Audio API 程序化合成音效（无音频文件）
export class Sfx {
  constructor() { this.ctx = null; this.muted = false; this.master = null; this.noiseBuf = null; this.last = {}; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.55;
    const comp = this.ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 6;
    this.master.connect(comp); comp.connect(this.ctx.destination);
    const len = this.ctx.sampleRate; this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.02); }
  ok(name, minGap) { if (!this.ctx || this.muted) return false; const t = this.ctx.currentTime; if (this.last[name] && t - this.last[name] < minGap) return false; this.last[name] = t; return true; }
  noise(t, dur, { type = 'lowpass', f0 = 2000, f1 = 200, q = 1, gain = 0.5, attack = 0.002 } = {}) {
    const c = this.ctx, src = c.createBufferSource(); src.buffer = this.noiseBuf; src.playbackRate.value = 0.7 + Math.random() * 0.6;
    const fl = c.createBiquadFilter(); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl); fl.connect(g); g.connect(this.master); src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
  }
  tone(t, dur, { type = 'square', f0 = 440, f1 = 110, gain = 0.3, attack = 0.002 } = {}) {
    const c = this.ctx, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  gun() { if (!this.ok('gun', 0.04)) return; const t = this.ctx.currentTime; this.noise(t, 0.09, { type: 'bandpass', f0: 3200, f1: 600, q: 0.9, gain: 0.35 }); this.tone(t, 0.07, { type: 'square', f0: 210 + Math.random() * 30, f1: 60, gain: 0.18 }); }
  enemyGun(heavy) { if (!this.ok('egun', 0.05)) return; const t = this.ctx.currentTime; this.noise(t, heavy ? 0.22 : 0.14, { f0: heavy ? 900 : 2400, f1: 120, gain: 0.22 }); this.tone(t, 0.12, { type: 'sawtooth', f0: heavy ? 140 : 520, f1: 50, gain: 0.1 }); }
  charge() { if (!this.ok('charge', 0.3)) return; const t = this.ctx.currentTime; this.tone(t, 0.9, { type: 'sine', f0: 300, f1: 1400, gain: 0.06, attack: 0.3 }); }
  jet() { if (!this.ok('jet', 0.15)) return; const t = this.ctx.currentTime; this.noise(t, 0.45, { type: 'bandpass', f0: 600, f1: 2600, q: 0.7, gain: 0.4, attack: 0.02 }); this.tone(t, 0.3, { type: 'sawtooth', f0: 90, f1: 220, gain: 0.08 }); }
  thrust() { if (!this.ok('thrust', 0.09)) return; const t = this.ctx.currentTime; this.noise(t, 0.12, { type: 'bandpass', f0: 1400, f1: 900, q: 0.6, gain: 0.12, attack: 0.01 }); }
  slam(k = 1) { if (!this.ok('slam', 0.1)) return; const t = this.ctx.currentTime; this.tone(t, 0.45, { type: 'sine', f0: 150, f1: 32, gain: 0.7 * k }); this.noise(t, 0.5, { f0: 1600, f1: 80, gain: 0.5 * k }); this.tone(t, 0.08, { type: 'square', f0: 90, f1: 40, gain: 0.25 }); }
  hit(crit) { if (!this.ok('hit', 0.03)) return; const t = this.ctx.currentTime; const f = crit ? 2600 : 1700 + Math.random() * 400; this.tone(t, 0.08, { type: 'triangle', f0: f, f1: f * 0.7, gain: 0.22 }); this.tone(t, 0.05, { type: 'square', f0: f * 1.51, f1: f, gain: 0.07 }); this.noise(t, 0.04, { type: 'highpass', f0: 5000, f1: 3000, gain: 0.15 }); }
  clank() { if (!this.ok('clank', 0.05)) return; const t = this.ctx.currentTime; this.tone(t, 0.06, { type: 'triangle', f0: 1100 + Math.random() * 500, f1: 700, gain: 0.08 }); }
  explode(big) { if (!this.ok('boom', 0.06)) return; const t = this.ctx.currentTime; this.noise(t, big ? 1.1 : 0.7, { f0: 2200, f1: 60, gain: 0.7, attack: 0.004 }); this.tone(t, big ? 0.8 : 0.5, { type: 'sine', f0: 110, f1: 28, gain: 0.6 }); }
  dive() { if (!this.ok('dive', 0.2)) return; const t = this.ctx.currentTime; this.tone(t, 0.25, { type: 'sawtooth', f0: 900, f1: 120, gain: 0.18 }); this.noise(t, 0.3, { type: 'bandpass', f0: 3000, f1: 400, q: 0.8, gain: 0.35, attack: 0.01 }); }
  diveSlam() { if (!this.ok('dslam', 0.15)) return; const t = this.ctx.currentTime; // 专属俯冲重击：次声下潜 + 爆裂 + 金属回响
    this.tone(t, 0.7, { type: 'sine', f0: 120, f1: 24, gain: 0.9 }); this.tone(t, 0.25, { type: 'square', f0: 70, f1: 30, gain: 0.35 });
    this.noise(t, 0.8, { f0: 2600, f1: 60, gain: 0.75, attack: 0.003 }); this.noise(t + 0.02, 0.12, { type: 'highpass', f0: 6000, f1: 2500, gain: 0.3 });
    [0.05, 0.11, 0.2].forEach((d, i) => this.tone(t + d, 0.25, { type: 'triangle', f0: 620 - i * 120, f1: 300, gain: 0.08 })); }
  pounce() { if (!this.ok('pounce', 0.1)) return; const t = this.ctx.currentTime; this.tone(t, 0.15, { type: 'sawtooth', f0: 300, f1: 900, gain: 0.08 }); }
  hurt() { if (!this.ok('hurt', 0.08)) return; const t = this.ctx.currentTime; this.tone(t, 0.25, { type: 'sawtooth', f0: 320, f1: 70, gain: 0.25 }); this.noise(t, 0.18, { f0: 1200, f1: 200, gain: 0.3 }); }
  wave() { if (!this.ok('wave', 0.5)) return; const t = this.ctx.currentTime; [0, 0.12, 0.24].forEach((d, i) => this.tone(t + d, 0.18, { type: 'square', f0: 330 * (1 + i * 0.26), f1: 330 * (1 + i * 0.26), gain: 0.08 })); }
}
