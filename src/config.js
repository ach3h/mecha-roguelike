// 全局可调参数（策划可直接改这里，或之后迁到 data/*.json）
// 世界单位：1 单位 = 1 个切片像素；高度 z 同单位（每层切片默认 1 单位厚）。
export const WORLD = {
  w: 1280, h: 1280,          // 场地尺寸
  gravity: 760,               // 单位/秒²
};

export const PLAYER = {
  radius: 11, hp: 100, speed: 132, accel: 1100, friction: 9,
  jumpVz: 270, jumpCost: 22, thrust: 980, thrustDrain: 55, energyMax: 100, energyRegen: 26,
  fireRate: 10, bulletSpeed: 640, bulletDmg: 1, bulletLife: 0.95, spread: 0.035,
  muzzleZ: 14,                // 地面站立时枪口高度（≈ torso.mountZ + muzzle.z）
  chestZ: 12,                 // 被瞄准/受击参考高度
  height: 23,                 // 碰撞体高度（子弹 z 在 [z, z+height] 内算命中）
  slamMinVz: 190,             // 落地速度超过它才触发重击
  dive: { minZ: 14, vz: -560, cost: 15, airControl: 0.5, radius: 118, dmg: 90, knockback: 560, launch: 230, hitstop: 0.085, shake: 0.95 }, // C / SLAM 空中俯冲重击
  invuln: 0.35,
};

// 视角预设：yaw 弧度（相对用户手动旋转）、squash 俯仰压扁、spacing 每层切片屏幕偏移、zoom 缩放（相对 320px 短边）
export const VIEWS = [
  { id: 'top',   name: '俯视 Top-Down',      yaw: 0,           squash: 0.9,  spacing: 0.42, zoom: 0.86, anchorY: 0.52, lookAhead: 60, aimYaw: 0 },
  { id: 'iso',   name: '斜45° Isometric',    yaw: Math.PI / 4, squash: 0.55, spacing: 0.9,  zoom: 1.06, anchorY: 0.55, lookAhead: 50, aimYaw: 0 },
  { id: 'chase', name: '近景跟拍 Chase Cam', yaw: 0,           squash: 0.64, spacing: 1.05, zoom: 1.75, anchorY: 0.68, lookAhead: 34, aimYaw: 0.22 },
];

// v0.2 DMG_SCALE = 10（docs/parts_catalog.json units.dmgScale）：敌机 HP ×10（40 / 70 / 260），玩家输出 ×10，敌方对玩家伤害不缩放
export const DMG_SCALE = 10;
// 敌机（对齐 docs/mvp_spec.md §6.2 chaser→ripper、shooter→bastion；数值按本 MVP 半尺度换算并调手感）
export const ENEMIES = {
  ripper:  { name: 'Ripper 近战突进', hp: 40, speed: 128, radius: 9,  mass: 0.7, height: 12, hoverZ: 0, contactDmg: 8, contactCd: 0.8,
             pounce: { range: 62, windup: 0.25, speed: 340, time: 0.32 }, score: 1, ring: '255,59,59', asset: { lower: null, upper: 'ripper' } },
  bastion: { name: 'Bastion 远程射击', hp: 70, speed: 58,  radius: 12, mass: 1.3, height: 21, hoverZ: 0, preferred: [170, 260],
             burst: 3, burstInterval: 0.12, cooldown: 2.0, telegraph: 0.5, bulletSpeed: 330, bulletDmg: 5, score: 2, ring: '255,59,59', asset: { lower: 'bastion_base', upper: 'bastion_turret' } },
  heavy:   { name: '重甲精英', elite: true, hp: 260, speed: 46, radius: 16, mass: 3.2, height: 30, hoverZ: 0, bulletDmg: 7, cooldown: 2.1, bulletSpeed: 230, stompDmg: 14, score: 5, ring: '255,200,60', asset: { lower: 'heavy_legs', upper: 'heavy_torso' } },
};

// 波次：前 3 波为手工表，之后循环（ripper 2+n，bastion 1+⌊n/2⌋，精英 ⌊(n-1)/2⌋）
export const WAVES = [
  { ripper: 3, bastion: 1 },
  { ripper: 4, bastion: 2 },
  { ripper: 5, bastion: 2, heavy: 1 },
];

// 障碍物类型：h = 高度（单位），决定碰撞/子弹遮挡/能否跳上去
export const OBSTACLES = {
  sandbag:   { name: '沙袋掩体', h: 16 },
  crate:     { name: '掩体箱',   h: 22 },
  container: { name: '集装箱',   h: 34 },
  pillar:    { name: '高柱',     h: 64 },
  wall:      { name: '掩体墙',   h: 52 },
};

export const FEEL = {
  hitstopKill: 0.045, hitstopCrit: 0.03, hitstopSlam: 0.055, hitstopHurt: 0.04,
  critChance: 0.1,
};
