// 场地、障碍物（带高度 h 的立体矩形）、空间网格与碰撞
import { WORLD, OBSTACLES } from './config.js';

export class Rng { constructor(s = 1) { this.s = s >>> 0 || 1; } next() { let x = this.s; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.s = x >>> 0; return this.s / 4294967296; } range(a, b) { return a + (b - a) * this.next(); } int(a, b) { return Math.floor(this.range(a, b + 1)); } }

const CELL = 64;

export class World {
  constructor(seed = 7) {
    this.w = WORLD.w; this.h = WORLD.h;
    this.obstacles = [];
    this.grid = new Map();
    this.generate(new Rng(seed));
  }
  add(type, x, y, w, d) {
    // 长障碍物切成 ≤48 单位的段，保证深度排序稳定
    const h = OBSTACLES[type].h;
    const seg = 48;
    const nx = Math.max(1, Math.ceil(w / seg)), ny = Math.max(1, Math.ceil(d / seg));
    const sw = Math.round(w / nx), sd = Math.round(d / ny);
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const o = { type, x: x + i * sw, y: y + j * sd, w: sw, d: sd, h, id: this.obstacles.length };
      o.cx = o.x + o.w / 2; o.cy = o.y + o.d / 2;
      this.obstacles.push(o);
    }
  }
  overlapsAny(x, y, w, d, pad) { return this.obstacles.some((o) => x < o.x + o.w + pad && x + w + pad > o.x && y < o.y + o.d + pad && y + d + pad > o.y); }
  generate(rng) {
    const C = this.w / 2;
    // 中央十字掩体墙 + 角落集装箱群 + 散布沙袋/箱子/高柱（中心出生点保持空旷）
    this.add('wall', C - 150, C - 230, 96, 16);
    this.add('wall', C + 60, C + 214, 96, 16);
    this.add('sandbag', C - 90, C + 70, 64, 14);
    this.add('sandbag', C + 40, C - 90, 64, 14);
    this.add('crate', C + 110, C + 20, 22, 22);
    this.add('crate', C - 140, C - 30, 22, 22);
    this.add('pillar', C - 220, C + 160, 26, 26);
    this.add('pillar', C + 200, C - 180, 26, 26);
    const tries = [['container', 40, 84], ['container', 84, 40], ['sandbag', 56, 14], ['sandbag', 14, 56], ['crate', 22, 22], ['crate', 24, 24], ['pillar', 24, 24], ['wall', 16, 80], ['wall', 80, 16]];
    let placed = 0;
    for (let k = 0; k < 400 && placed < 34; k++) {
      const [type, w, d] = tries[rng.int(0, tries.length - 1)];
      const x = Math.round(rng.range(60, this.w - 60 - w)), y = Math.round(rng.range(60, this.h - 60 - d));
      if (Math.hypot(x + w / 2 - C, y + d / 2 - C) < 150) continue;
      if (this.overlapsAny(x, y, w, d, 46)) continue;
      this.add(type, x, y, w, d); placed++;
      if (type === 'container' && rng.next() < 0.5) { const cx = x + (w > d ? rng.int(4, w - 26) : -26); const cy = y + (w > d ? -26 : rng.int(4, d - 26)); if (!this.overlapsAny(cx, cy, 22, 22, 2)) this.add('crate', cx, cy, 22, 22); }
    }
    // 边界墙
    const T = 18;
    for (let x = 0; x < this.w; x += 48) { this.add('wall', x, -T, 48, T); this.add('wall', x, this.h, 48, T); }
    for (let y = 0; y < this.h; y += 48) { this.add('wall', -T, y, T, 48); this.add('wall', this.w, y, T, 48); }
    for (const o of this.obstacles) {
      for (let gx = Math.floor(o.x / CELL); gx <= Math.floor((o.x + o.w) / CELL); gx++)
        for (let gy = Math.floor(o.y / CELL); gy <= Math.floor((o.y + o.d) / CELL); gy++) {
          const k = gx + ',' + gy; if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(o);
        }
    }
  }
  /** 查询圆形范围内的障碍物（去重） */
  near(x, y, r) {
    const out = new Set();
    for (let gx = Math.floor((x - r) / CELL); gx <= Math.floor((x + r) / CELL); gx++)
      for (let gy = Math.floor((y - r) / CELL); gy <= Math.floor((y + r) / CELL); gy++) {
        const a = this.grid.get(gx + ',' + gy); if (a) for (const o of a) out.add(o);
      }
    return out;
  }
  /** (x,y) 处、高度 z 以下最高的可站立表面 */
  surfaceAt(x, y, z, r = 0) {
    let s = 0;
    for (const o of this.near(x, y, r + 2)) {
      if (o.h <= z + 0.5 && x + r * 0.5 > o.x && x - r * 0.5 < o.x + o.w && y + r * 0.5 > o.y && y - r * 0.5 < o.y + o.d) s = Math.max(s, o.h);
    }
    return s;
  }
  /** 圆-矩形碰撞滑行：只与高于 z+step 的障碍物碰撞；返回是否撞上 */
  collide(e, step = 1.5) {
    let hit = false;
    for (let it = 0; it < 2; it++) for (const o of this.near(e.x, e.y, e.r + 4)) {
      if (o.h <= e.z + step) continue;
      const px = Math.max(o.x, Math.min(e.x, o.x + o.w)), py = Math.max(o.y, Math.min(e.y, o.y + o.d));
      let dx = e.x - px, dy = e.y - py; const d2 = dx * dx + dy * dy;
      if (d2 >= e.r * e.r) continue;
      hit = true;
      if (d2 < 1e-6) { // 圆心在矩形内：沿最近边推出
        const l = e.x - o.x, r = o.x + o.w - e.x, t = e.y - o.y, b = o.y + o.d - e.y, m = Math.min(l, r, t, b);
        if (m === l) e.x = o.x - e.r; else if (m === r) e.x = o.x + o.w + e.r; else if (m === t) e.y = o.y - e.r; else e.y = o.y + o.d + e.r;
        continue;
      }
      const d = Math.sqrt(d2), push = e.r - d; dx /= d; dy /= d;
      e.x += dx * push; e.y += dy * push;
      const vn = e.vx * dx + e.vy * dy; if (vn < 0) { e.vx -= vn * dx; e.vy -= vn * dy; } // 去掉法向速度 → 平滑滑行
    }
    return hit;
  }
  /** 点 (x,y,z) 是否在障碍物内部（子弹遮挡） */
  solidAt(x, y, z) {
    for (const o of this.near(x, y, 1)) if (z < o.h && x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.d) return o;
    return null;
  }
  /** 简单视线检测：从 a 到 b 在给定高度是否被障碍物遮挡 */
  lineBlocked(ax, ay, az, bx, by, bz) {
    const L = Math.hypot(bx - ax, by - ay), n = Math.ceil(L / 8);
    for (let i = 1; i < n; i++) { const t = i / n; if (this.solidAt(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t)) return true; }
    return false;
  }
}
