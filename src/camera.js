// 相机：yaw 旋转 + squash 俯仰压扁 + spacing 切片沿屏幕竖轴偏移 + zoom，三视角平滑插值
import { VIEWS } from './config.js';

const lerp = (a, b, t) => a + (b - a) * t;
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

export class Camera {
  constructor() {
    this.viewIndex = 1;
    this.x = 0; this.y = 0;
    this.yaw = VIEWS[1].yaw; this.squash = VIEWS[1].squash; this.spacing = VIEWS[1].spacing; this.zoomRel = VIEWS[1].zoom; this.anchorY = VIEWS[1].anchorY;
    this.userYaw = 0; this.targetUserYaw = 0;
    this.base = 1;     // 由屏幕短边换算的基础缩放
    this.zoom = 1;
    this.W = 640; this.H = 360;
    this.shakeX = 0; this.shakeY = 0; this.shVX = 0; this.shVY = 0; this.trauma = 0;
    this.cos = 1; this.sin = 0;
  }
  get view() { return VIEWS[this.viewIndex]; }
  setView(i) { this.viewIndex = ((i % VIEWS.length) + VIEWS.length) % VIEWS.length; }
  /** 立即应用当前视角参数（启动时不做插值） */
  snapView() { const v = this.view; this.yaw = v.yaw + this.userYaw; this.squash = v.squash; this.spacing = v.spacing; this.zoomRel = v.zoom; this.anchorY = v.anchorY; }
  cycle() { this.setView(this.viewIndex + 1); }
  resize(W, H) { this.W = W; this.H = H; this.base = Math.min(W, H) / 320; }

  /** 方向性震屏：给相机一个屏幕空间方向的冲量（弹簧衰减） */
  kick(dx, dy, amount) { this.shVX += dx * amount * 60; this.shVY += dy * amount * 60; }
  shake(amount) { this.trauma = Math.min(1.2, this.trauma + amount); }

  update(dt, target, aimScreenAngle) {
    const v = this.view;
    const k = 1 - Math.exp(-dt * 6.5);              // 视角切换平滑插值（约 0.5s 收敛）
    this.userYaw += angDiff(this.userYaw, this.targetUserYaw) * (1 - Math.exp(-dt * 10));
    const aimYaw = v.aimYaw * Math.max(-1.2, Math.min(1.2, aimScreenAngle || 0)); // 跟拍：随瞄准轻微偏转
    const tYaw = v.yaw + this.userYaw + aimYaw;
    this.yaw += angDiff(this.yaw, tYaw) * k;
    this.squash = lerp(this.squash, v.squash, k);
    this.spacing = lerp(this.spacing, v.spacing, k);
    this.zoomRel = lerp(this.zoomRel, v.zoom, k);
    this.anchorY = lerp(this.anchorY, v.anchorY, k);
    this.zoom = this.zoomRel * this.base;
    this.cos = Math.cos(this.yaw); this.sin = Math.sin(this.yaw);
    // 跟随：目标点 + 朝瞄准方向前瞻
    const tk = 1 - Math.exp(-dt * 8);
    this.x = lerp(this.x, target.x + target.lx * v.lookAhead, tk);
    this.y = lerp(this.y, target.y + target.ly * v.lookAhead, tk);
    // 震屏弹簧
    const stiff = 420, damp = 18;
    this.shVX += (-stiff * this.shakeX - damp * this.shVX) * dt;
    this.shVY += (-stiff * this.shakeY - damp * this.shVY) * dt;
    this.shakeX += this.shVX * dt; this.shakeY += this.shVY * dt;
    this.trauma = Math.max(0, this.trauma - dt * 2.2);
  }
  snap(target) { this.x = target.x; this.y = target.y; }

  get ox() { const t = this.trauma * this.trauma * 6 * this.base; return this.W / 2 + this.shakeX * this.base + (Math.random() - 0.5) * t; }
  get oy() { const t = this.trauma * this.trauma * 6 * this.base; return this.H * this.anchorY + this.shakeY * this.base + (Math.random() - 0.5) * t; }

  /** 世界 → 相机旋转空间 (rx, ry)；ry 越大越靠近镜头（用于深度排序） */
  rot(x, y) { const dx = x - this.x, dy = y - this.y; return [dx * this.cos + dy * this.sin, -dx * this.sin + dy * this.cos]; }
  /** 世界 → 屏幕（需传入本帧 ox, oy 保证一致） */
  project(x, y, z, ox, oy) {
    const [rx, ry] = this.rot(x, y);
    return [ox + rx * this.zoom, oy + ry * this.squash * this.zoom - z * this.spacing * this.zoom];
  }
  /** 屏幕 → 世界（在高度 z 的水平面上求交） */
  unproject(sx, sy, z, ox, oy) {
    const rx = (sx - ox) / this.zoom;
    const ry = (sy - oy + z * this.spacing * this.zoom) / (this.squash * this.zoom);
    return [this.x + rx * this.cos - ry * this.sin, this.y + rx * this.sin + ry * this.cos];
  }
  /** 屏幕方向向量 → 世界方向（用于 WASD/摇杆按镜头方向移动） */
  screenDirToWorld(ix, iy) {
    const ry = iy;
    let wx = ix * this.cos - ry * this.sin, wy = ix * this.sin + ry * this.cos;
    const l = Math.hypot(wx, wy) || 1; const m = Math.min(1, Math.hypot(ix, iy));
    return [(wx / l) * m, (wy / l) * m];
  }
}
