# 机甲肉鸽（Mecha Roguelike）MVP 策划规格

> 文档版本：v0.1-draft（2026-12-01）· 面向：机甲-开发 / 机甲-美术 · 状态：待 ach li 确认
>
> 本文分两部分：
> - **第一部分：v0.1 基础版规格**（必须做完并通过验收，§1–§8）
> - **第二部分：v0.2+ 肉鸽扩展路线图**（只定方向和接口，不要求 v0.1 实现，§9）
> - 附录：配置 JSON 草案（§10），所有数值均为**初值**，必须可热调。

---

# 第一部分：v0.1 基础版规格

## 1. 项目定位与 v0.1 目标

### 1.1 核心体验关键词
| 关键词 | 落地含义 |
|---|---|
| 重装甲机动感 | 有惯性的加减速、腿部转向有角速度上限、落地有硬直和冲击 |
| 垂直空间博弈 | 喷射跳跃改变 Z 高度 → 越过低掩体、在空中向下射击、落地砸人 |
| 高反馈打击感 | 顿帧 / 震屏 / 击退 / 闪白 / 粒子 / 合成音效，全部参数化 |
| 轻量渲染 | HTML5 Canvas 2D + Sprite-Stacking，单 HTML 可跑，不依赖 WebGL |

### 1.2 v0.1 验收边界
**做：** 1 台玩家机甲（腿部 + 上身双层 Stack）；移动 / 冲刺 / 喷射跳跃 / 空中射击 / 落地震荡；3 种视角一键切换；键鼠 + 触屏双操控；3 类障碍物（低掩体、高柱、燃料桶）；1 主武器 + 1 副武器；2 种测试敌机（追击型 + 射击型）+ 静态靶；无限波次循环；打击感全套参数；热调面板（dat.GUI 风格或自制）。

**不做：** 肉鸽强化 / 武器库 / 随机地图 / Boss / 存档 / 联网 / 剧情 / 正式美术与音频素材（用程序生成切片 + Web Audio 合成占位）/ 寻路以外的复杂 AI。

### 1.3 统一坐标系与工程约定（对齐 `/workspace/sprite-stack-car`）
- **世界坐标**：X 向右、Y 向下（屏幕下方 = 世界 +Y，与 car demo 一致），Z 向上为高度。地面 `z = 0`。
- **单位**：`1 u（世界单位）= 1 体素 = 1 切片层 = 缩放 1× 时 1 像素`。设计换算 **16 u ≈ 1 m**（仅供讨论，代码不使用米）。
- **像素缩放**：整数 `pixelScale`，范围 1–6，默认 3（同 car demo「Pixel size」）。每层在缩放 s 下绘制 s 次、各偏 1px，避免层间缝隙（同 helicopter-stack 做法）。
- **投影（所有视角共用一个公式，只换参数）**：
  ```
  // 相机参数：yaw ψ（绕 Z 轴旋转）、squash（俯角压缩 0.5~1）、spacing（每层屏幕偏移倍数）、s = pixelScale × zoom
  dx = wx - camX;  dy = wy - camY
  rx =  cosψ·dx + sinψ·dy
  ry = -sinψ·dx + cosψ·dy
  sx = W/2 + rx·s
  sy = H/2 + ry·squash·s - wz·spacing·s
  ```
  ψ = 0 时退化为 car demo 的 `projectWorld()`：`sy = oy + wy·squash·scale − wz·spacing·scale`。
- **物理步长**：固定 60 Hz（`dt = 1/60`），累加器 + 渲染插值，单帧最多补 5 步；高速弹丸（> 600 u/s）用扫掠检测或 120 Hz 子步（同 car demo 高速时 1/120 的做法）。
- **深度排序**：按旋转后的 `ry`（脚底点）升序画，同 `ry` 时按 `z` 升序；阴影最先画。
- **资产尺寸基线**：机甲腿部 Stack `40×40×20` 层，上身 Stack `40×40×28` 层（叠在腿顶 z=20 处，总高 48 u ≈ 3 m）；追击敌机 `24×24×16`；射击敌机 `32×32×28`；切片朝向统一 **车头 / 机头朝 −Y（屏幕上方）**，美术按 helicopter-stack 的 sheet 规范（列 = 层，行 = 动画帧）出图。

---

## 2. 机甲移动与喷射跳跃

### 2.1 地面移动
| 参数 | 初值 | 说明 |
|---|---|---|
| `moveMaxSpeed` | 180 u/s | 地面最高速 |
| `moveAccel` | 900 u/s² | 0→满速 0.2 s |
| `moveDecel` | 1200 u/s² | 松手刹停 0.15 s（重量感来自转向，不来自滑行） |
| `airControl` | 0.6 | 空中加速度倍率；空中最高速 = 地面 × 0.9 |
| `legTurnRate` | 360 °/s | 腿部朝向追随移动方向的最大角速度 |
| `torsoTurnRate` | 720 °/s | 上身追随准星的最大角速度（几乎即时，保证"指哪打哪"） |
| `bodyRadius` | 18 u | 圆形碰撞体 |

- **双层 Sprite-Stack**：腿部 Stack 用 `legHeading`（追移动方向，速度 < 10 u/s 时保持不动），上身 Stack 用 `torsoHeading`（追瞄准方向），两者独立旋转。腿部移动时加 ±1 u 上下起伏（步频 3 Hz），落地/冲刺时上身前倾 2 层偏移，体现重量。
- **反向行走**：移动方向与上身朝向夹角 > 110° 时，腿部朝向取移动方向的反向（倒退走，速度 × 0.8），避免腿部 180° 来回甩。

### 2.2 冲刺（Dash）——与喷射燃料共用能量池
| 参数 | 初值 |
|---|---|
| 键位 | `Shift` / 触屏 DASH 键 |
| `dashSpeed` | 420 u/s，持续 0.18 s（位移 ≈ 76 u），之后按 `moveDecel` 回落 |
| `dashFuelCost` | 25（燃料上限 100） |
| `dashCooldown` | 0.6 s |
| 规则 | 方向取当前移动输入，无输入则取腿部朝向；空中可用 1 次（水平冲刺，期间 `vz` 冻结），落地重置；冲刺期间无敌帧 **不给**（v0.1），但免疫小型敌人击退 |

### 2.3 喷射跳跃状态机（Z 轴）
```
Grounded ──(跳跃输入 & fuel ≥ takeoffCost & jumpCD 结束)──▶ Takeoff
Takeoff  ──(takeoffTime 结束)──▶ Ascending          // 喷口点火，下蹲 2 层，不可取消
Ascending──(vz ≤ 0 且未按住)──▶ Descending
Ascending/Descending ──(按住跳跃 & fuel > 0)──▶ Boost
Boost    ──(松开 或 fuel = 0)──▶ Descending
Descending──(z ≤ groundZ)──▶ Landing
Landing  ──(landRecover 结束)──▶ Grounded
任意空中态 ──(离开平台边缘且未起跳)──▶ Descending（开启土狼时间）
```

| 参数 | 初值 | 说明 |
|---|---|---|
| `gravity` | 900 u/s² | |
| `takeoffTime` | 0.06 s | 点火预备（4 帧），输入到离地的唯一延迟 |
| `jumpVz0` | 260 u/s | 短按小跳顶点 ≈ 260²/(2·900) = **37.6 u**，可越 24 u 低掩体 |
| `takeoffFuelCost` | 12 | |
| `boostAccel` | 1080 u/s² | 净上升加速度 +180 u/s²（按住缓慢升高） |
| `boostMaxVzUp` | 140 u/s | Boost 上升速度上限 |
| `hoverMode` | 到达 `zMax` 时锁定 `vz = 0`（悬停）| |
| `zMax` | 96 u | 最大滞空高度（< 高柱 128 u，保证高柱永远不可越过） |
| `fuelMax` | 100 | |
| `boostBurn` | 45 /s | 满燃料约 2 s 滞空 |
| `fuelRegen` | 60 /s | 仅在 Grounded 时 |
| `fuelRegenDelay` | 0.35 s | 落地 / 冲刺后延迟再恢复 |
| `jumpCooldown` | 0.25 s | 从落地起计，防止兔子跳刷高度 |
| `coyoteTime` | 0.10 s | 离开平台后仍可起跳 |
| `jumpBuffer` | 0.12 s | 落地前提前按跳跃，落地后自动起跳（仍受 jumpCooldown 约束，缓冲期间保留输入） |
| 燃料耗尽 | 燃料条闪红 + "噗噗"熄火音效，直到 `fuel ≥ 20` 才能再起跳（防抖） |

### 2.4 空中开火
- 所有武器**空中均可开火**，空中散布 × 1.2。
- 弹丸为 3D 直线：起点 `muzzle = (x, y, z + muzzleZ)`，`muzzleZ = 34 u`；终点见 §3.4 瞄准反投影。地面开火时弹道水平；空中开火瞄准地面目标时弹道向下倾斜，**下倾角上限 35°**（超出则夹到 35°）。
- 空中每发主武器给机甲反向水平冲量 15 u/s（后坐漂移，Boost 时减半），副武器 60 u/s。

### 2.5 越障与平台规则
障碍物数据：`footprint`（AABB 或圆）、`height h`、`standable`（顶面可站立）。机甲当前支撑高度为 `groundZ`（地面 0 或所站平台顶面 h）。

1. **水平碰撞判定**：机甲圆与障碍物 footprint 相交时，若 `z ≥ h − stepTolerance`（`stepTolerance = 4 u`）→ 不阻挡（在上方飞过）；否则 → 阻挡，沿墙面滑动（去掉法向速度分量，保留切向）。
2. **地面不可"走上"掩体**：地面状态下 `z = 0 < 24 − 4`，低掩体必须跳过——这是有意设计。
3. **落在顶面**：Descending 时，若机甲**中心点**在 `standable` 障碍物 footprint 内且 `z` 从上方穿过 `h` → `groundZ = h`，进入 Landing，站在顶面上（可在上面射击、再起跳）。
4. **边缘滑落**：中心点不在 footprint 内但圆与之重叠、且 `z` 落到 `h` 以下 → 视为撞到侧面：给 60 u/s 的外推速度（沿最近边法线），继续下落到地面。**保证任何情况下不会卡在边缘**。
5. **走出平台**：站在顶面时中心点离开 footprint → `groundZ` 恢复为 0，进入 Descending，开启土狼时间。
6. **高柱**：`h = 128 > zMax`，任何高度都阻挡，顶面 `standable = false`。
7. **防卡死兜底**：若某帧检测到机甲与 `z < h − stepTolerance` 的障碍物重叠（被推入、生成错误），沿最小穿透向量推出。

### 2.6 落地冲击（Landing Shockwave）
取落地瞬间 `impactVz = |vz|` 和下落高度 `fallH = peakZ − groundZ`：

| 档位 | 条件 | 硬直 `landRecover` | 冲击波半径 | 伤害 | 击退 | 震屏 trauma | 顿帧 |
|---|---|---|---|---|---|---|---|
| 轻落地 | `impactVz < 300` | 0.05 s | — | — | — | 0 | — |
| 中落地 | `300 ≤ impactVz < 420` 或 `fallH ≥ 48` | 0.12 s | 64 u | 8 | 220 u/s | 0.25 | 30 ms |
| 重落地 | `impactVz ≥ 420` 或 `fallH ≥ 80` | 0.22 s | 96 u | 18 | 380 u/s | 0.45 | 60 ms |
| 俯冲重击 | 空中按 `下砸`（`Ctrl` / 触屏长按跳跃时下拉）| 0.28 s | 112 u | 30 | 420 u/s | 0.6 | 80 ms |

- 俯冲：消耗 15 燃料，立即 `vz = −600 u/s`，期间可水平移动 × 0.5。
- 伤害随距离线性衰减到 40%；击退方向为圆心指向敌人；对追击型敌机附带 0.4 s 打断。
- **冲击波被高柱遮挡**（圆心到敌人的连线穿过高柱则无效），不被低掩体遮挡。
- 视觉：地面扩散尘环（0.3 s 从 0 扩到半径，alpha 0.8→0）、8–16 颗尘土粒子、地面裂纹贴花 4 s 淡出。

### 2.7 落地投影阴影（高度感知核心）
- 椭圆阴影画在 `groundZ`（如在低掩体正上方，阴影投在掩体顶面，否则在地面）。
- `t = clamp((z − groundZ) / zMax, 0, 1)`；半径 `= 20 u × (1 − 0.35·t)`，alpha `= 0.45 × (1 − 0.6·t)`；椭圆纵横比 = 当前 `squash`。
- 空中时在阴影中心画一个 4 px 的准心点，帮助判断落点；`z > 48` 时阴影外加一个细圆环提示"可落在此平台"。

---

## 3. 多视角切换与双端操控

### 3.1 三种视角（+ 自由旋转扩展）
| 模式 | 快捷键 | `ψ`（yaw）| `squash` | `spacing` | `zoom` | 用途 |
|---|---|---|---|---|---|---|
| ① 俯视战术 Top | `1` | 0°（固定） | 0.95 | 0.35 | 0.85 | 弹幕闪避、全局观察，Stack 几乎压成平面 |
| ② 斜 45° 经典 Sprite-Stack（**默认**）| `2` | 45°（固定） | 0.65 | 1.0 | 1.0 | 厚度感最强，Z 跳跃最易读 |
| ③ 近景斜后跟拍 Chase | `3` | 跟随腿部朝向（见下）| 0.50 | 1.25 | 1.35 | 沉浸、压迫感，Stack 旋转优势拉满 |
| ④ 自由旋转（扩展，v0.1 可选）| `4` 或在 ②/③ 下按 `Q/E`、右键拖拽 | 用户控制，Q/E 90 °/s，拖拽 0.3 °/px | 继承当前 | 继承 | 继承 | 观察 / 调试 |

- **一键循环**：`V` / 触屏右上 VIEW 按钮按 ①→②→③→① 循环。
- **平滑过渡**：0.30 s，`easeInOutCubic`；ψ 走最短弧插值，`squash/spacing/zoom` 线性插值后再缓动。过渡期间渲染和瞄准**都使用当前插值参数**（保证过渡中依然指哪打哪）。
- **Chase 的 ψ**：目标 `ψ = −legHeading`（让机甲前进方向朝屏幕上方），以 `k = 4 /s` 指数平滑跟随，偏差 < 20° 时不跟（死区），机甲静止时不跟。相机位于机甲前方 80 u（让前方视野更大）。

### 3.2 相机相对移动（Camera-Relative Movement）
```
input = (ix, iy)            // 键盘 WASD 或左摇杆，屏幕空间：右 = +x，上 = −y，长度 clamp 到 1
// 屏幕方向反旋转回世界（squash 不影响方向，因为是对地面平面的水平方向）
wx =  cosψ·ix − sinψ·iy
wy =  sinψ·ix + cosψ·iy
moveDir = normalize(wx, wy) × |input|
```
- **输入基准锁存**：Chase 模式下相机在转，若每帧都用实时 ψ 会出现"按住 W 画圈"。规则：方向键/摇杆从 0 变为非 0 时锁存当时的 ψ 作为 `inputBasis`，持续按住期间使用锁存值，松开或方向变化 > 45° 时重新锁存。Top/斜 45° 模式 ψ 固定，无此问题。

### 3.3 遮挡处理
- 高柱（及任何 `h > 机甲当前 z + 48` 的物体）在屏幕上覆盖机甲时（其排序在机甲之后绘制，且屏幕包围盒与机甲包围盒相交）：
  - 该物体在以机甲为中心、半径 56 px 的圆内 alpha 降为 0.35（用 `globalCompositeOperation` 打洞或分两次绘制）；
  - 机甲额外绘制 1 px 青色描边剪影（`#5FE3FF`，alpha 0.8）。
- 敌人被遮挡同理，描边用红色 `#FF5050`。

### 3.4 鼠标瞄准反投影（3 种视角通用）
已知鼠标屏幕坐标 `(mx, my)`、目标平面高度 `zp`：
```
rx = (mx − W/2) / s
ry = (my − H/2 + zp·spacing·s) / (squash·s)
wx = camX + cosψ·rx − sinψ·ry
wy = camY + sinψ·rx + cosψ·ry
```
- **平面选择规则**：
  1. 先在 `zp = 0`（地面）求点 P0；若 P0 附近 24 u 内有敌人，**改用该敌人中心高度**重解（吸附到敌人身体，避免空中瞄准时打到敌人脚下）。
  2. 机甲在地面：弹道水平，`zp = muzzleZ`（瞄准点即鼠标所指的"枪口高度平面"点），实际射向为水平方向。
  3. 机甲在空中：用 P0 作为落点，弹道从枪口指向 P0，下倾角 > 35° 时夹到 35°。
- 屏幕准星画在鼠标位置；另在世界中画一个"预计命中点"小十字（射线与第一个障碍/地面的交点），让空中射击可读。

### 3.5 镜头前瞻（Look-Ahead）
- `lead = clamp((aimWorld − mechaPos) × 0.25, 半径 120 u)`；Chase 模式额外 + 机头方向 80 u。
- 相机位置以 `k = 6 /s` 指数阻尼追 `mechaPos + lead`；震屏叠加在最终相机上，不进入阻尼。
- 触屏：右摇杆方向 × 100 u 作为 lead。

### 3.6 触屏操控（与键鼠完全对等）
自动启用条件：首次 `touchstart` 时切换 UI；键鼠输入出现时自动隐藏触屏控件。布局以**安全区内**横屏为基准（竖屏时整体按短边缩放）。

| 控件 | 位置 | 尺寸 | 行为 |
|---|---|---|---|
| 左·移动摇杆 | 屏幕左 40% 区域任意按下处生成（浮动原点）| 半径 64 css px，死区 0.15 | 输出 `(ix, iy)`，走 §3.2 相机相对移动 |
| 右·瞄准摇杆 | 屏幕右 40% 区域浮动 | 半径 64 css px，死区 0.20 | 方向 = 瞄准方向；**推幅 > 0.5 自动开火**（主武器）；松手保持最后瞄准方向 0.5 s |
| JUMP | 右下，瞄准区上方偏外 | 直径 72 px | 点按小跳；按住 Boost；按住中下滑 > 40 px 触发俯冲 |
| DASH | JUMP 左侧 | 直径 56 px | 冲刺 |
| 副武器 | JUMP 上方 | 直径 56 px | 发射火箭，带冷却扇形遮罩 |
| VIEW | 右上角 | 48 px | 一键循环视角 |
| 暂停 | 左上角 | 40 px | |

- 触屏瞄准方向换算：取机甲屏幕位置 + 摇杆方向 × 200 px 的屏幕点，按 §3.4 反投影得到世界瞄准点，因此在任何视角下都"摇杆指哪打哪"。
- **辅助瞄准（仅触屏）**：瞄准方向 ±12° 锥内、600 u 内最近的敌人，瞄准方向向其吸附 60%；键鼠无辅助。
- 多点触控按 `touch.identifier` 绑定控件，按钮区域优先于摇杆生成区。
- 键鼠全键位：`WASD` 移动 · 鼠标瞄准 · 左键主武器（按住连发）· 右键副武器（自由旋转模式下右键拖拽为旋转，副武器改为 `F`）· `Space` 跳跃/Boost · `Ctrl` 俯冲 · `Shift` 冲刺 · `V`/`1–4` 视角 · `Q/E` 旋转 · `Tab` 热调面板 · `R` 重开 · `P` 暂停。

---

## 4. 障碍物与掩体交互

### 4.1 分级体系
| 类别 | 示例 | 高度 h | 碰撞 | 顶面可站 | 可跳越 | 弹道交互 | 可破坏 | v0.1 |
|---|---|---|---|---|---|---|---|---|
| A 低矮掩体 Low Cover | 矮墙、沙袋、集装箱底座 | 16 / 24 u | AABB | ≥ 32 u 宽的可站 | ✅ 小跳即可 | 阻挡 `z < h` 的弹丸；空中开火可越过并向下打 | ❌ | ✅ |
| B 高大掩体 High Cover / Pillar | 钢柱、建筑残骸 | 128 u | AABB / 圆 | ❌ | ❌（> zMax）| 阻挡所有直线弹道和冲击波；仅 v0.2 抛物线/导弹可越过 | ❌ | ✅ |
| C 可破坏 Hazard | 燃料桶 | 20 u（r 14 圆）| 圆 | ❌ | ✅ | 被弹丸命中扣血 | ✅ HP 20，爆炸半径 72 u、伤害 30（伤敌也伤己 50%）、击退 360 u/s、trauma 0.5 | ✅ 1 种 |
| C' 薄装甲板 | 可打穿的隔板 | 48 u | AABB | ❌ | ❌ | 阻挡至被打破 | ✅ HP 80 | ❌（v0.2）|
| 边界墙 | 场地外墙 | 160 u | AABB | ❌ | ❌ | 阻挡 | ❌ | ✅ |

**弹丸 vs 障碍判定**：弹丸每子步检查与 footprint 的线段相交，并求交点处弹丸高度 `zHit`；`zHit < h` → 命中障碍（火花 + 碎屑），否则飞过。因此：
- 射击型敌机枪口高 20 u，躲在 24 u 矮墙后**互相打不到**；
- 玩家跳到 z ≥ ~10（枪口 ≥ 44 u）即可越墙向下射击——这是 v0.1 最重要的"垂直博弈"验证点。
- 敌人受击判定也是 3D 的：敌人碰撞体为圆柱（半径 r，高度 hEnemy），弹丸 `z` 在 `[0, hEnemy]` 内才算命中。

### 4.2 v0.1 测试场地布局（`1600 × 1200 u`）
坐标原点在左上，中心 `(800, 600)`。外墙厚 32 u。

```
 y\x  0        400        800        1200       1600
  0   ┌──────────────────────────────────────────┐
      │ G1        P2         P1          P3    G2 │   G = 敌机出生门（4 个角）
 240  │     P5 ┌─L─┐                ┌─L─┐  P6    │   P = 高柱 128u
      │        │ Q1 B           Q2 B │           │   L = 低矮墙 24u
 400  │          └──             ──┘   C2       │   S = 沙袋 16u
      │ T              ┌──S──┐                   │   C = 集装箱底座 24u（顶面可站）
 600  │ T  P7    L     │ CTR │     L      P8     │   B = 燃料桶
      │ T              └──S──┘                   │   T = 测试靶位（静态靶，西侧测试区）
 800  │      C1  ┌──          ──┐                │   ★ = 玩家出生点 (800, 860)
      │          │ Q3 B   ★   B Q4 │             │
 960  │     P9 └─L─┘    L(正前)   └─L─┘  P10     │
      │ G4                                   G3 │
 1200 └──────────────────────────────────────────┘
```

| 区域 | 内容（中心坐标 / 尺寸，单位 u） |
|---|---|
| 中心交火区 CTR | 半径 220 开阔区；中心两段沙袋 `(800,520) 160×16 h16`、`(800,680) 160×16 h16`，形成可跳跃的"十字路口" |
| 四象限低掩体环 Q1–Q4 | 每象限一组 L 形矮墙（两段 `160×24`，h24），开口朝中心；Q1 `(440,320)`、Q2 `(1160,320)`、Q3 `(440,880)`、Q4 `(1160,880)`；每组旁 1 个燃料桶 |
| 集装箱底座 | C1 `(300,800) 96×48 h24`、C2 `(1300,400) 96×48 h24`，顶面可站，用于"站高台射击"测试 |
| 外圈高柱 P1–P10 | `64×64 h128`：P1 `(800,140)`、P2 `(480,140)`、P3 `(1120,140)`、P5 `(260,260)`、P6 `(1340,260)`、P7 `(260,600)`、P8 `(1340,600)`、P9 `(260,960)`、P10 `(1340,960)`；柱间留 ≥ 120 u 通道（机甲直径 36 u 的 3 倍以上） |
| 西侧测试区 T | `x 48–200, y 440–760` 宽敞空地 + 3 个静态靶（1 个在 `(140,600)` 小矮墙后），用于纯手感测试，不刷敌 |
| 出生门 G1–G4 | 四角 `(96,96)` `(1504,96)` `(1504,1104)` `(96,1104)` |
| 出生点 ★ | `(800, 860)`，机头朝 −Y |

**开局 30 秒体验路径**（布局按此设计）：出生正前方 `(800,760)` 有一段 `200×24 h24` 矮墙 → 第 1 秒就要跳过去；矮墙后 `(800,600)` 区放 1 个静态"掩护靶"（矮墙挡住地面子弹，跳起来才打得到）；左前方 P9 / 右前方 P10 方向第一波射击型敌机出现，迫使玩家绕柱挡弹；HUD 首次出现时提示"按 V 切换视角"。

---

## 5. 打击感参数（Game Feel Spec）

### 5.1 参数矩阵（直接进 `config.feel`）
| 参数 | 轻击（机炮单发）| 中击（火箭 / 中落地）| 重击（击杀 / 重落地 / 燃料桶爆炸）|
|---|---|---|---|
| 顿帧 hitstop | 0 ms | 35 ms | 70 ms |
| 顿帧对象 | — | 受击方 + 攻击方 | 全局 timeScale = 0.05（UI、粒子不停）|
| 顿帧冷却 | — | 120 ms 内不重复触发 | 200 ms 内只取最大值，不叠加 |
| 震屏 trauma 增量 | +0.04（方向性后坐） | +0.25（全向）| +0.45（全向）|
| 击退脉冲 | 25 u/s | 220 u/s | 380 u/s |
| 闪白 | 2 帧（33 ms）| 3 帧（50 ms）| 4 帧（66 ms）+ 尺寸 1.1× 回弹 |
| 粒子 | 火花 3–5 | 火花 8 + 碎屑 4 | 爆炸 24 + 黑烟 6 + 残骸 Stack |
| 音效 | 命中 tick，音量 0.4 | 重击 thump 0.7 | 爆炸 1.0 |

### 5.2 顿帧（Hitstop）
- 实现：`hitstopTimer` 期间逻辑步跳过受影响实体（局部）或全局 `timeScale` 降到 0.05（全局）；渲染、UI、相机震动照常。
- **防卡死**：机炮（10 发/秒）轻击不触发顿帧；任意 1 秒内顿帧总时长上限 150 ms，超出部分丢弃。

### 5.3 震屏（Trauma 模型）
```
trauma = min(1, trauma + Δ)          // 每次事件累加
trauma -= traumaDecay·dt              // traumaDecay = 1.6 /s
shake = trauma²                       // 平方让小冲击很轻、大冲击很猛
offset = maxOffset·shake·noise(t·freq)   // maxOffset = 10 px（屏幕像素，与 pixelScale 无关），freq = 25 Hz，Perlin/值噪声
angle  = maxAngle·shake·noise2(t·freq)   // maxAngle = 1.5°
```
- **方向性后坐**：开火时朝射击反方向推相机 `recoilKick = 2 px`，以 `k = 20 /s` 回弹，不走噪声。
- 设置项：震屏强度 0 / 50% / 100%（乘在 `maxOffset/maxAngle` 上），默认 100%。

### 5.4 击退（Knockback）
```
v_knock += dir × impulse / mass × (1 − superArmor)
v_knock *= exp(−knockDamp·dt)         // knockDamp = 8 /s（约 0.3 s 停下）
```
- 质量：玩家 2.0、追击型 0.6、射击型 1.2、静态靶 ∞。玩家霸体系数 `superArmor`：常态 0.5、冲刺中 1.0。
- **撞墙**：击退速度 > 150 u/s 时撞到障碍 → 额外 5 伤害 + 30 ms 顿帧 + trauma 0.1 + 尘土；速度反弹系数 0.2。
- 空中目标受击退时同时给 `vz += 60 u/s`（轻微挑起）。

### 5.5 受击闪白（Hit Flash）
- 装甲受击：整块 Stack 叠加纯白 `#FFFFFF`（`source-atop` 填充或预生成白色剪影切片缓存）。
- 护盾受击（v0.2 预留）：蓝白 `#9FE8FF`，外加一圈 6 px 六边形网格涟漪。
- 玩家受击：闪红 `#FF4040` 2 帧 + 屏幕边缘红色晕影 0.3 s。

### 5.6 粒子与特效（全部程序生成）
| 特效 | 规格 |
|---|---|
| 枪口焰 | 2 帧，3 层菱形（白→黄→橙），长度 10–14 u，随机旋转 ±10°，附 1 帧点光（径向渐变 `lighter` 叠加）|
| 弹壳 | 每发 1 颗，侧向抛出 60–90 u/s、`vz = 120 u/s`，3D 抛物线，落地弹跳 2 次（反弹 0.4），1.5 s 淡出，同屏上限 80 |
| 命中火花 | 3–8 条短线，速度 150–300 u/s，0.15 s；命中障碍为橙色、命中敌机为白黄 |
| 装甲碎屑 | 2×2 体素小块，带 Z 轴抛物线和落地弹跳，0.8 s |
| 击毁爆炸 | 0.5 s 爆炸球（圆环扩散 + 闪光帧）、黑烟 6 团上升 30 u/s 并扩大，残骸：敌机 Stack 压扁到 30% 高度、变暗 60%，保留 6 s |
| 尘环 | 见 §2.6 |

### 5.7 音效（Web Audio API 合成占位）
| 音效 | 合成方案 |
|---|---|
| 机炮开火 | 白噪声 40 ms → bandpass 1.2 kHz(Q=1) + 方波 140→60 Hz 30 ms，包络 1 ms 起 / 40 ms 衰减 |
| 火箭发射 | 噪声 250 ms，lowpass 800→3000 Hz 扫频（嘶声）|
| 爆炸 | 布朗噪声 500 ms，lowpass 2000→150 Hz 指数扫频 + 正弦 50 Hz 200 ms |
| 命中金属 | 三角波 1800 Hz + 2700 Hz 60 ms，快速衰减 |
| 喷射 | 循环粉噪声 + lowpass 600 Hz，音量随 Boost 推力；熄火：3 次 30 ms 噪声脉冲 |
| 落地 | 正弦 70→40 Hz 150 ms + 噪声 60 ms，音量按落地档位 0.4/0.7/1.0 |
- **音高抖动**：每次播放 `playbackRate/detune` 随机 ±8%。
- **叠音上限**：同一音效同时最多 4 个（新的顶掉最旧的），全局最多 16 个；机炮开火最少间隔 50 ms。
- 主混音 → `DynamicsCompressor`（threshold −18 dB）防爆音；首个用户输入后再 `resume()` AudioContext。

---

## 6. v0.1 最小战斗循环

### 6.1 武器
| 武器 | 键位 | 参数 |
|---|---|---|
| 主武器：连发机炮 | 左键按住 / 右摇杆推满 | 射速 10 发/s，伤害 6，弹速 900 u/s，射程 700 u，散布 ±3°（空中 ±3.6°），无弹匣（v0.1）；双枪管左右交替出膛（枪口偏移 ±8 u）|
| 副武器：火箭 | 右键 / F / 触屏键 | 冷却 1.2 s，弹速 520 u/s（0.15 s 内从 200 加速到 520），直接命中 40 + 溅射半径 56 u 伤害 20（衰减到 50%），中击档打击感，溅射被高柱遮挡 |

### 6.2 测试敌机
| 敌机 | 尺寸 | HP | 移动 | 攻击 | AI |
|---|---|---|---|---|---|
| 静态靶 | 圆柱 r 16 h 32 | 无限（显示伤害数字 + DPS）| — | — | 测试区 / 掩护靶 |
| **追击型 Chaser**（小机器人）| r 12 h 16 | 30 | 150 u/s，转向 540 °/s | 接触伤害 8，0.8 s 冷却；距离 < 40 u 时 0.25 s 前摇后扑击 260 u/s | 流场寻路（32 u 网格，每 0.5 s 重算一次，以玩家为汇点）；群体分离力半径 28 u；**不能跳**，玩家站上集装箱时围在下方 |
| **射击型 Shooter**（炮台步行机）| r 16 h 28，枪口高 20 | 50 | 90 u/s，保持与玩家 300–450 u，有视线时停步射击 | 3 连发，每发间隔 0.12 s，每轮间隔 2.0 s；弹速 380 u/s，伤害 5；开火前 0.5 s 枪口红光预警 | 无视线（被高柱或矮墙挡）时绕行寻找视线点；会利用矮墙（选一个"墙后、能看见玩家空中位置"的点）|

- 玩家：HP 100，无护盾（v0.1），受击后 0.5 s 无敌帧；死亡后 2 s 显示结算（存活波数、击杀数），`R` 重开。

### 6.3 波次循环
| 波次 | 内容 | 出生门 |
|---|---|---|
| W1 | 追击 ×4 | 随机 2 个门 |
| W2 | 射击 ×2 + 追击 ×3 | 4 门各 1–2 |
| W3 | 射击 ×3 + 追击 ×6（分两批，间隔 4 s）| 4 门 |
| 循环 | 回到 W1，**每轮** HP +15%、数量 +1（交替加给两类）、射击型弹速 +5% | |

- 出生前 1.0 s 门口地面红色闪烁圈预警；场上剩余敌人 = 0 后休整 3 s（HUD 倒计时，燃料瞬间回满）进入下一波。
- 同屏敌人上限 16（性能和可读性底线）。
- HUD：HP 条、燃料条（起跳阈值刻度线）、副武器冷却、波次 / 轮次、当前视角名、FPS（调试）。

### 6.4 v0.1 验收清单
**移动与跳跃**
- [ ] WASD/左摇杆在 3 种视角及过渡中方向都与屏幕一致；Chase 下按住 W 不画圈
- [ ] 腿部跟移动、上身跟准星，倒退走不甩腿
- [ ] 短按跳顶点 ≈ 38 u、按住可升到 96 u 悬停、燃料 2 s 左右耗尽；土狼时间 / 跳跃缓冲可感知
- [ ] 小跳能越过 24 u 矮墙；任何高度都过不去高柱；高柱侧面滑墙不卡
- [ ] 能落到集装箱顶面并站立射击；边缘落下必定滑落到地面，100 次随机测试无卡死
- [ ] 中/重落地、俯冲触发冲击波，伤害 + 击退 + 尘环 + 震屏，被高柱遮挡
- [ ] 阴影随高度缩小变淡，在掩体上方投到掩体顶面

**射击与掩体**
- [ ] 空中可开火，弹道可越过矮墙向下命中墙后靶；地面时矮墙挡弹
- [ ] 射击型敌机在矮墙后与地面玩家互相打不到，玩家跳起后可打到它（它也能打到玩家）
- [ ] 鼠标/触屏在 3 种视角下准星指哪打哪（误差 < 4 屏幕 px，单元测试：投影→反投影往返）

**视角与操控**
- [ ] `V` / `1–3` / 触屏 VIEW 一键切换，0.3 s 平滑过渡无跳帧
- [ ] 高柱遮挡机甲时局部半透明 + 描边
- [ ] 触屏：双摇杆 + JUMP/DASH/副武器/VIEW，多点同时操作无串扰；推右摇杆自动开火

**打击感与循环**
- [ ] 三档打击感参数全部来自 config，热调面板实时生效
- [ ] 机炮连续命中 5 s 无卡顿感（顿帧上限生效）；震屏强度可调到 0
- [ ] 2 种敌机 3 波循环可无限进行，难度逐轮上升
- [ ] 中端笔记本 Chrome 1080p、16 敌 + 满粒子 ≥ 60 FPS；中端手机 Safari ≥ 45 FPS（可降 pixelScale）

---

## 7. 渲染与性能基线（Sprite-Stack 工程约束）
- 每个 Stack 实体预渲染 **旋转缓存**：腿部/上身各 64 个角度（5.625°/档）× 当前 pixelScale 的离屏 canvas（squash/spacing 变化时失效重建；视角过渡期间直接实时绘制，结束后重建缓存）。
- 障碍物（静态）在视角固定时预烘焙到背景层；Chase 模式（ψ 持续变化）下改为逐层实时画，数量控制在 ~40 个以内。
- 粒子用对象池；同屏粒子上限 400。
- 整体 `imageSmoothingEnabled = false`，所有屏幕坐标取整，避免像素抖动。

## 8. 热调面板（Tab）
分组：Movement / Jump / Camera(每个视角的 ψ、squash、spacing、zoom) / Feel / Weapons / Enemies / Waves / Debug（碰撞框、弹道线、流场、阴影辅助、慢动作 0.25×）。参数修改实时写入 `localStorage`，提供"导出 JSON / 恢复默认"按钮，导出格式即 §10。

---

# 第二部分：v0.2+ 肉鸽扩展路线图

## 9. 扩展蓝图

### 9.1 版本节奏
| 版本 | 内容 |
|---|---|
| v0.2 | 武器库 5 类 + 三选一强化（每类 4–6 个），护盾系统，薄装甲板可破坏物 |
| v0.3 | 房间制关卡 + 障碍模板池随机生成，精英敌人词缀 |
| v0.4 | Boss ×1、局外成长（解锁武器/机甲底盘）、正式美术与音频 |

### 9.2 武器库（5 类）
| 类别 | 核心机制 | 手感定位 | Z 轴协同 |
|---|---|---|---|
| 机炮 | 高射速、过热条（满后强制冷却 1.5 s）| 稳定持续输出 | 悬停时过热速度 −30%（"空中炮台"）|
| 霰弹 | 7 弹丸扇形 30°，近距离全中伤害高 | 贴脸爆发、击退大 | **空中俯冲霰弹**：俯冲时开火弹丸散布收窄 50%、落地冲击 +50% |
| 光束 | 持续射线，伤害随照射时间递增，可穿透 1 个目标 | 精准、需要跟枪 | 高空照射时射线斜向下，可同时穿过矮墙后的多个敌人 |
| 导弹 | 锁定（准星扫过目标自动锁，最多 6 个），抛物线弹道**可越过高柱** | 延迟高回报、范围 | **高空锁敌**：z > 64 时锁定数 +2、锁定速度 ×1.5 |
| 近战光刃 | 3 段连斩，前冲 40 u，可格挡弹丸（第 2 段）| 高风险高爽感 | **跳斩**：空中攻击变下劈，落地触发小型冲击波 + 劈砍伤害 ×1.5 |

### 9.3 局内三选一强化
- 触发：每清 1 波（或房间）弹出 3 张卡；稀有度 普通 70% / 稀有 25% / 传说 5%；可花资源刷新 1 次。
- **强化池分层**：

| 层 | 示例 |
|---|---|
| 武器改造 | 射速 +15%、弹丸 +1、穿透 +1、命中附带燃烧、击杀爆炸 |
| 机动喷射 | 燃料上限 +25、Boost 消耗 −20%、空中二段冲刺、zMax +32 |
| 装甲护盾 | 最大 HP +20、护盾 30（3 s 不受击后再生）、落地硬直 −50% |
| 通用核心 | 拾取范围 +50%、冷却 −10%、低血量时伤害 +25% |

- **构筑（Synergy）示例**（集齐 2–3 张关键卡触发额外效果，卡面标注"联动"）：
  1. **滞空导弹雨**：导弹 + "悬停推进器" + "多重锁定" → 悬停时每 1.5 s 自动对锁定目标齐射，悬停不耗燃料前 1 s。
  2. **落地冲击震荡流**：俯冲强化 + "重型底盘" + "震荡核心" → 冲击波半径 +60%，落地后 2 s 内再起跳燃料减半，形成"跳-砸-跳"循环；冲击波击杀回复燃料。
  3. **过热光束穿透流**：光束 + "过载线圈" + "散热失效" → 过热时不停火，射线变粗、穿透无限、伤害 ×2，但每秒自损 3 HP。
  4. **高速贴脸光刃流**：光刃 + "冲刺充能" + "残影" → 冲刺路径造成伤害，冲刺后 1 s 内光刃攻速 +50%，击杀重置冲刺冷却。
  5. **（补充）空中霰弹炮台**：霰弹 + "悬停推进器" + "弹丸 +2" → 悬停开火后坐不再推动机甲，霰弹射程 +40%。

### 9.4 波次、随机场地与事件
- **节奏曲线**：每层 6 房间 = 战斗 ×3（强度 1→2→3）→ 精英房 → 事件/商店 → Boss；房间内 2–4 波，强度按"紧张—释放"锯齿上升，休整期 3–5 s。
- **障碍模板池**：房间 = 3×3 格的 512 u 模块，每模块从模板池（开阔 / 矮墙阵 / 柱林 / 高台集装箱 / 燃料桶陷阱 …）抽取；生成后做**镜像对称**（左右或中心对称）保证公平，然后对 32 u 流场网格做 BFS 校验：所有出生门、玩家出生点、出口互相连通，且任意位置到最近高柱/矮墙 ≤ 300 u（保证有掩体可用），否则重抽。
- **随机事件**：补给空投（落地前 3 s 地面标记，可被敌人抢）、轨道炮轰炸（地面预警圈，鼓励跳到高台）、EMP 风暴（燃料恢复暂停 10 s）、宝箱机器人逃跑。
- **精英词缀**：护盾、分裂、跳跃（会喷射跳跃追击）、狙击（激光预瞄 1 s）。
- **Boss 预告**：重型四足机甲——阶段 1 地面扫射 + 冲撞撞碎矮墙；阶段 2 起飞悬停投下集束弹（逼玩家利用高柱）；阶段 3 坠落震地波（考验跳跃时机）。

---

## 10. 附录：配置 JSON 草案（`config/mecha_v01.json`）
```json
{
  "version": "0.1",
  "world": { "unitsPerMeter": 16, "fixedDt": 0.016667, "maxSubsteps": 5, "fastProjectileSubstepHz": 120, "pixelScale": 3 },
  "mecha": {
    "bodyRadius": 18, "hp": 100, "mass": 2.0, "superArmor": 0.5, "muzzleZ": 34,
    "move": { "maxSpeed": 180, "accel": 900, "decel": 1200, "airControl": 0.6, "airMaxSpeedMul": 0.9,
              "legTurnRate": 360, "torsoTurnRate": 720, "backpedalAngle": 110, "backpedalSpeedMul": 0.8 },
    "dash": { "speed": 420, "duration": 0.18, "fuelCost": 25, "cooldown": 0.6, "airCharges": 1 },
    "jump": { "gravity": 900, "takeoffTime": 0.06, "vz0": 260, "takeoffFuelCost": 12,
              "boostAccel": 1080, "boostMaxVzUp": 140, "zMax": 96,
              "fuelMax": 100, "boostBurn": 45, "fuelRegen": 60, "fuelRegenDelay": 0.35, "relightThreshold": 20,
              "cooldown": 0.25, "coyoteTime": 0.10, "jumpBuffer": 0.12, "stepTolerance": 4, "edgePushSpeed": 60,
              "slam": { "fuelCost": 15, "vz": -600, "airControlMul": 0.5 } },
    "landing": [
      { "id": "light",  "minImpactVz": 0,   "minFallH": 0,  "recover": 0.05 },
      { "id": "medium", "minImpactVz": 300, "minFallH": 48, "recover": 0.12, "radius": 64,  "damage": 8,  "knockback": 220, "feel": "medium" },
      { "id": "heavy",  "minImpactVz": 420, "minFallH": 80, "recover": 0.22, "radius": 96,  "damage": 18, "knockback": 380, "feel": "heavy" },
      { "id": "slam",   "fromSlam": true,                   "recover": 0.28, "radius": 112, "damage": 30, "knockback": 420, "feel": "heavy" }
    ],
    "shadow": { "baseRadius": 20, "minScale": 0.65, "baseAlpha": 0.45, "alphaFalloff": 0.6 }
  },
  "camera": {
    "transitionTime": 0.30, "easing": "easeInOutCubic", "followK": 6, "leadFactor": 0.25, "leadMax": 120,
    "occlusion": { "holeRadiusPx": 56, "alpha": 0.35, "outlinePlayer": "#5FE3FF", "outlineEnemy": "#FF5050" },
    "views": {
      "top":   { "key": "1", "yaw": 0,  "squash": 0.95, "spacing": 0.35, "zoom": 0.85 },
      "iso45": { "key": "2", "yaw": 45, "squash": 0.65, "spacing": 1.0,  "zoom": 1.0, "default": true },
      "chase": { "key": "3", "yaw": "followLegs", "squash": 0.50, "spacing": 1.25, "zoom": 1.35,
                 "followK": 4, "deadZoneDeg": 20, "forwardOffset": 80 },
      "free":  { "key": "4", "rotateSpeed": 90, "dragDegPerPx": 0.3 }
    },
    "cycleOrder": ["top", "iso45", "chase"]
  },
  "touch": {
    "moveStick": { "zone": "left40", "radius": 64, "deadZone": 0.15 },
    "aimStick":  { "zone": "right40", "radius": 64, "deadZone": 0.20, "autoFireThreshold": 0.5, "holdAimTime": 0.5 },
    "buttons": { "jump": 72, "dash": 56, "secondary": 56, "view": 48, "pause": 40, "slamSwipePx": 40 },
    "aimAssist": { "coneDeg": 12, "range": 600, "strength": 0.6 }
  },
  "obstacleTypes": {
    "lowWall":   { "class": "lowCover",  "height": 24,  "standableMinWidth": 32, "blocksBulletsBelowH": true, "destructible": false },
    "sandbag":   { "class": "lowCover",  "height": 16,  "standable": false, "blocksBulletsBelowH": true },
    "container": { "class": "lowCover",  "height": 24,  "standable": true },
    "pillar":    { "class": "highCover", "height": 128, "standable": false, "blocksShockwave": true },
    "fuelBarrel":{ "class": "hazard", "shape": "circle", "radius": 14, "height": 20, "hp": 20,
                   "explosion": { "radius": 72, "damage": 30, "selfDamageMul": 0.5, "knockback": 360, "feel": "heavy" } },
    "boundary":  { "class": "wall", "height": 160 }
  },
  "arena": {
    "size": [1600, 1200], "spawn": { "pos": [800, 860], "heading": -90 },
    "gates": [[96, 96], [1504, 96], [1504, 1104], [96, 1104]],
    "obstacles": [
      { "type": "lowWall", "pos": [800, 760], "size": [200, 24] },
      { "type": "sandbag", "pos": [800, 520], "size": [160, 16] },
      { "type": "pillar",  "pos": [800, 140], "size": [64, 64] },
      { "type": "container", "pos": [300, 800], "size": [96, 48] },
      { "type": "fuelBarrel", "pos": [500, 360] }
    ],
    "targets": [{ "pos": [800, 600], "type": "dummy" }, { "pos": [140, 600], "type": "dummy" }]
  },
  "feel": {
    "hitstopBudgetPerSec": 150,
    "shake": { "decay": 1.6, "maxOffsetPx": 10, "maxAngleDeg": 1.5, "freq": 25, "recoilKickPx": 2, "recoilReturnK": 20, "userScale": 1.0 },
    "knockDamp": 8, "wallSlam": { "minSpeed": 150, "damage": 5, "hitstop": 30, "trauma": 0.1, "bounce": 0.2 },
    "tiers": {
      "light":  { "hitstopMs": 0,  "hitstopScope": "none",  "hitstopCooldownMs": 0,   "trauma": 0.04, "knockback": 25,  "flashFrames": 2, "sparks": [3, 5],  "sfx": "hitTick",  "volume": 0.4 },
      "medium": { "hitstopMs": 35, "hitstopScope": "pair",  "hitstopCooldownMs": 120, "trauma": 0.25, "knockback": 220, "flashFrames": 3, "sparks": [8, 8],  "debris": 4, "sfx": "thump", "volume": 0.7 },
      "heavy":  { "hitstopMs": 70, "hitstopScope": "global","hitstopCooldownMs": 200, "globalTimeScale": 0.05, "trauma": 0.45, "knockback": 380, "flashFrames": 4, "flashScalePop": 1.1, "sparks": [24, 24], "smoke": 6, "sfx": "explosion", "volume": 1.0 }
    },
    "flashColors": { "armor": "#FFFFFF", "shield": "#9FE8FF", "player": "#FF4040" },
    "audio": { "pitchJitter": 0.08, "voicesPerSfx": 4, "voicesGlobal": 16, "minIntervalMs": { "cannon": 50 }, "compressorThresholdDb": -18 }
  },
  "weapons": {
    "autocannon": { "slot": "primary", "rate": 10, "damage": 6, "speed": 900, "range": 700, "spreadDeg": 3, "airSpreadMul": 1.2, "airRecoil": 15, "barrelOffset": 8, "maxDownAngleDeg": 35, "feel": "light" },
    "rocket": { "slot": "secondary", "cooldown": 1.2, "speedStart": 200, "speed": 520, "accelTime": 0.15, "damage": 40, "splashRadius": 56, "splashDamage": 20, "splashFalloff": 0.5, "airRecoil": 60, "feel": "medium" }
  },
  "enemies": {
    "chaser":  { "radius": 12, "height": 16, "hp": 30, "speed": 150, "turnRate": 540, "mass": 0.6,
                 "contactDamage": 8, "contactCooldown": 0.8, "pounce": { "range": 40, "windup": 0.25, "speed": 260 },
                 "separationRadius": 28, "flowFieldCell": 32, "repathInterval": 0.5 },
    "shooter": { "radius": 16, "height": 28, "muzzleZ": 20, "hp": 50, "speed": 90, "mass": 1.2,
                 "preferredRange": [300, 450], "burst": 3, "burstInterval": 0.12, "burstCooldown": 2.0,
                 "bulletSpeed": 380, "damage": 5, "telegraph": 0.5 },
    "dummy":   { "radius": 16, "height": 32, "hp": null }
  },
  "waves": {
    "list": [
      { "id": "W1", "spawns": [{ "enemy": "chaser", "count": 4 }] },
      { "id": "W2", "spawns": [{ "enemy": "shooter", "count": 2 }, { "enemy": "chaser", "count": 3 }] },
      { "id": "W3", "spawns": [{ "enemy": "shooter", "count": 3 }, { "enemy": "chaser", "count": 6, "split": 2, "splitDelay": 4 }] }
    ],
    "loop": true, "perLoop": { "hpMul": 1.15, "countAdd": 1, "shooterBulletSpeedMul": 1.05 },
    "telegraph": 1.0, "breakTime": 3.0, "refuelOnBreak": true, "maxAlive": 16
  }
}
```
> `arena.obstacles` 只列了示例，完整布局按 §4.2 表格填写。

---

## 待 ach li 确认的开放问题
1. 单位换算 16 u ≈ 1 m（机甲高 3 m）是否合适？还是沿用 car demo 的 26.4 u/m（机甲会显得更大、场地更小）？
2. 默认视角定为 ② 斜 45°，是否同意？Chase 视角跟腿部还是跟上身朝向（当前选腿部，避免鼠标瞄准与相机互相拉扯）？
3. 俯冲下砸键 `Ctrl` 在浏览器里可能与快捷键冲突，备选 `C` 或空中再按一次 `Space`+`S`。
4. v0.1 是否需要弹匣/过热（当前不做，留给 v0.2 机炮过热）。
