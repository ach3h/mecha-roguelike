# Mecha Roguelike · 美术与资产规范（v0.1 草案）

> 负责：机甲-美术　｜　协同：机甲-策划、机甲-开发
> 渲染目标：**HTML5 Canvas Sprite-Stacking**（像素切片逐层堆叠 + 多视角切换），参考 `ach3h/racing-demo`。
> 所有资产由脚本生成，可复现：`python3 assets/scripts/mecha_concepts.py`（Pillow + NumPy，无随机数，重跑结果逐字节一致）。

---

## 1. 参考：`ach3h/racing-demo` 要点

| 项 | racing-demo 的做法 | 本项目沿用 / 调整 |
|---|---|---|
| 仓库形态 | GitHub 上只有 `index.html`（约 898 KB，单文件 JS + Canvas，切片以 PNG 内嵌）。与本机 `/workspace/racing-public/index.html`、`/workspace/sprite-stack-car/demo.html` 的 blob SHA 相同 (`a28306e…`)；生成管线在 `/workspace/sprite-stack-car/`（`slice.py` + 每辆车的 `car.json`） | 同样走「Python 生成切片 → Canvas 运行时堆叠」 |
| 切片尺寸 / 层数 | 按真实比例换算：DEX 赛车 60×120 px × 36 层（宽 × 长 × 高），其他车 50–62 × 111–126 × 35–44 层 | 主角机甲 **48×48 px**，下盘 20–23 层 + 上身 22–26 层 |
| 排列 | **水平条 strip**：第 0 层（最底）在最左，往右逐层向上（`slices.png` = 2160×120 = 36×60） | 相同：`lower_slices.png` / `upper_slices.png` |
| 朝向 | 车头朝切片图 **+y（下）** | 改为车头朝 **+x（右）**，正好对上 Canvas 的 `rotate(angle)`：0 rad 指向右 |
| 配色 | 四视图量化成一张共享色板（约 28–52 色，**不抖动**），侧面按高度压暗（`shade` 0.16–0.22） | 每台机甲 ≤ 25 色，每种材质 5 个色阶（rim / hi / base / shade / dark），不抖动 |
| 明暗与轮廓 | 去掉原图的黑描边，靠色块和压暗出体积 | 切片烘焙顶面高光 + 顶面边缘 rim + 底面压暗；运行时外围再描 1 px 深色轮廓（俯视下更好认） |
| 渲染 | 每个体素按深度投影成对齐像素的小方块，带 z-buffer；内部分辨率 = 窗口 ÷ Pixel size（桌面 3，手机 2），最后最近邻放大 | 预览脚本用同样的「体素方块 + 深度排序」；运行时用逐层 `drawImage` 就够了 |
| 视角参数 | Slice spacing 默认 1（范围 0.5–2），俯视压扁 tilt 0.75，有追尾 / 座舱视角，载入时切片一层层落下拼成整车 | 斜视 layerStep 1.0、地面压扁 0.6；俯视 layerStep 0–0.35；建议沿用「叠层落下」做出场 / 复活动画 |

本机原先没有 `/workspace/mecha-roguelike/`，也没找到「机甲-策划 / 机甲-开发」的规格文档。下面的尺寸和上下半身拆分是美术侧先定的草案，策划或开发如果另有要求，按他们的改。

---

## 2. 主角机甲：三套方案

| | A 重装工业 BULWARK-A | B 敏捷突击 VANGUARD-B | C 暗黑赛博 WRAITH-C |
|---|---|---|---|
| 目录 | `mecha/concept_a_industrial/` | `mecha/concept_b_vanguard/` | `mecha/concept_c_cyber/` |
| 切片 | 48×48 | 48×48 | 48×48 |
| 下盘层数 / 上身层数 | 20 / 22（总 42） | 23 / 26（总 49） | 23 / 26（总 49） |
| 上身挂载 `mount_z` | 20 | 23 | 23 |
| 主色 | 工业黄 `#E8B12A`、铁灰 `#5C6370`、黑 `#24262C`、警戒黑 `#1A1B1F` | 白 `#E8ECF2`、钴蓝 `#2A5BD0`、红 `#E0353C`、黄 `#F6C431` | 哑光黑 `#24252B`、炭灰 `#3A3D47`、鎏金 `#C8922E` |
| 发光 | 目镜橙 `#FF8A1F`、尾焰 `#FFA733` | 目镜青 `#3EF2FF`、尾焰 `#5FD4FF` | 霓虹品红 `#FF2BD6`、光刃青 `#2CF2FF`、尾焰紫 `#C04BFF` |
| 外轮廓色 | `#120F0A` | `#141A2A` | `#3A1240`（暗紫，避免黑机体在黑背景里糊掉） |
| 右臂（主武器） | 重炮 + 弹鼓，枪口 (47, 39, z5.5) | 脉冲步枪，枪口 (47, 38.5, z5.5) | 霓虹炮（三道品红线圈），枪口 (44, 37.5, z4.5) |
| 左臂（副武器） | 黑黄条纹防爆盾，撞击点 (36, 8, z6) | 钴蓝小盾 / 光剑抽出点 (36, 4.5, z3.5) | 青色光刃，刃尖 (47.5, 9.5, z4) |
| 喷口 | 背包 2 个大喷口 + 胫后 2 个；另有 2 根排气烟囱 | 背包 2 个 + V 形推进翼翼尖 2 个 + 胫后 2 个 | 流线背包 1 个大喷口 + 反关节膝后 2 个 |
| 剪影要点 | 宽厚方肩甲（外缘警戒条纹 + 顶灯），粗腿大靴 | 尖肩甲 + 红条，V 字天线，修长双腿，背后 V 翼 | 后掠刃状肩甲、背鳍、后掠金角，反关节腿 + 爪趾 |
| 玩法暗示 | 血厚、慢、跳得短但落地重 | 中等血量、快，可长距离滑翔冲刺 | 血薄、极快，闪跳 |

### 2.1 坐标与切片约定（三套通用）
- 体素体积 `(Z, Y, X)`：**X = 前方**（切片图向右），**Y = 机体右侧**（切片图向下，即面朝 +x、y 轴向下时机体的右手边），Z = 层号（0 = 最底）。
- 轴心：切片中心 `(24, 24)`（像素边界坐标）。上下半身都绕各自中心旋转，中心在同一根竖轴上。
- 挂点：`spec.json → points` 里的 `x, y` 用像素边界坐标（体素 i 占 [i, i+1)），`z` 是**该部件内**的层号。换成世界坐标：把 `(x-24, y-24)` 按部件朝向旋转，高度 = 部件 `z_base` + z（上身的 `z_base` = `mount_z`）。误差在 ±0.5 px 以内，特效对齐够用。
- 下盘 = 双足 / 腿 / 髋 / 腿部推进器，顶层是圆形腰部转台（圆的，所以上身转到任何角度都不穿帮）。上身 = 躯干 / 驾驶舱、肩甲、头 / 目镜、喷射背包、双臂武器。
- 下盘跟**移动方向**转，上身跟**瞄准方向**转（鼠标 / 右摇杆），两者完全独立。预览图里的「AIM ≠ MOVE」一栏就是这个效果。
- 每张 PNG 的 alpha 只有 0 / 255，没有半透明，也没有抗锯齿。

### 2.2 色阶规则（烘焙在切片里）
| 色阶 | 用在哪 |
|---|---|
| rim | 顶面最外一圈（边缘高光，让轮廓锐利） |
| hi | 其余顶面 |
| base | 侧壁（斜视和侧视时看到的主要颜色） |
| shade | 下盘第 0 层（贴地的环境光遮蔽） |
| dark | 朝下的底面 |
| 发光材质 | 不受光照；宽发光面中间用 hi（白热芯），边缘用 base（饱和色） |

---

## 3. 基础敌机规范（草案，尺寸对齐 `docs/mvp_spec.md` §6.2）

**和主角区分的原则**
1. **色相隔离**：主角用 黄 / 白蓝 / 黑金 + 橙、青、品红发光。敌机统一用**锈红 / 军绿**两大色系，发光统一用**酸性黄绿 `#9BFF3A`**；进入攻击前摇（mvp_spec 里扑击前 0.25 s、开火前 0.5 s）时，发光改成**危险红 `#FF3B3B`** 闪烁。主角身上任何部位都不用黄绿发光。
2. **轮廓**：敌机外轮廓用暗红 `#3A0A0E`；主角用各自的冷色或中性深色轮廓。
3. **体量**：敌机比主角矮小（追击型高 16 u、射击型高 28 u，主角 42–49 层），一眼就是「被打的」。精英怪再放大到 1.3 倍，另加金色或白色描边。
4. **地面标识**：脚下画一个 1 px 的地面环，敌机红 `#FF3B3B` 半透明 35%，主角青 `#3EF2FF` 半透明 35%。

| | 敌机 1：近战突进型 Chaser「Ripper」 | 敌机 2：远程射击型 Shooter「Bastion」 |
|---|---|---|
| 剪影 | 前倾的四足 / 猎犬式小机器人，前面一对大钳爪，背部尖刺；从上往下看是「楔形 + 两只钳」 | 粗短三足步行底座 + 能转的双管炮塔；从上往下看是「三角底座 + 长炮管」 |
| 切片 | **24×24 px × 16 层**，单个堆叠，整体朝移动方向转（mvp_spec：r12 h16） | 底座 **32×32 × 10 层**（跟移动方向转）+ 炮塔 **32×32 × 18 层**（跟目标转），`mount_z` = 10，总高 28（mvp_spec：r16 h28，枪口高 20） |
| 主色 | 锈红 `#B8402F`、焦褐 `#4A2A22`、骨白 `#D8CFC0`（钳刃） | 军绿 `#5F6B3A`、橄榄暗 `#2E3320`、锈橙 `#B0662E`（炮管末端） |
| 发光 | 眼和关节 `#9BFF3A`；扑击前摇转为 `#FF3B3B`，并逐帧闪烁 | 炮塔传感器 `#9BFF3A`；开火前 0.5 s 炮口转为 `#FF3B3B` 预警，同时画 1 px 瞄准线 |
| 挂点（v0.1 实际资产） | `bite`：前端 (24, 12, z5) | `muzzle_L / muzzle_R`：(32, 11) / (32, 21)，炮塔内 z3.5（离地 13.5 层） |

---

## 4. 场地障碍物规范（草案，数值对齐 `docs/mvp_spec.md` §2 / §4）

mvp_spec 的跳跃参数：短按小跳顶点约 37.6 u，`zMax` 为 96 u。主角站着时总高 42–49 层；下盘 20–23 层，大约在腰部高度。

| | 障碍 1：低矮掩体（可跃过） | 障碍 2：高大柱体（阻挡） |
|---|---|---|
| 形态 | 矮墙 / 沙袋 / 集装箱底座，顶面带青色反光条 | 钢柱 / 建筑残骸，顶端有一盏指示灯 |
| 切片 | 矮墙一段 **160×24 px**（可拼成 L 形）+ 短模块 **32×24 px** + 南北向版本 24×160 | **64×64 px**（条图 8192×64） |
| 层数 | **24 层**（另有 16 层的矮版）。站在地面时正好挡住机甲下盘（腿 20–23 层），上身和武器露在外面：视觉上就是「躲腿不躲身」。小跳 37.6 > 24：跳起时脚底明显高过墙顶，影子投在墙顶（mvp_spec §2：阴影画在 groundZ） | **128 层**（> zMax 96 + 机甲身高）：任何高度都越不过去；斜视时柱体挡住机甲，按 mvp_spec §3 把遮挡区域半透明化，并给机甲画青色剪影 |
| 主色 | 混凝土蓝灰 `#6B7280` / 暗 `#3F4552`，青色反光条 `#4FB3BF`（低饱和） | 冷钢 `#3B4250` / `#252A35`，铆接带 `#59606E`，顶灯冷白 `#DDEBFF`（不用橙或红，免得和主角 A、敌机警示混淆） |
| 规则 | 环境色饱和度 ≤ 35%，亮度在主角和敌机之间，**永远不用发光色**（发光只属于角色、弹道和可破坏物） | 柱身每 16 层画一道深色接缝，方便看出高度；顶面 8 层略亮，表示「不可站立」的金属帽 |
| 可破坏物（附） | 燃料桶 r14 h20 → **28×28 × 20 层**，危险红 `#C8323A` 桶身，加一道白色警示带。它是场景里唯一允许发红光的物件（受击后闪 `#FF3B3B`） | — |

---

## 5. HTML5 Canvas Sprite-Stacking 渲染建议

```js
// 每台机甲：先画影子 -> 下盘 L 层 -> 上身 U 层；ctx.imageSmoothingEnabled = false
function drawStack(ctx, img, layers, w, h, x, y, angle, zBase, step, squash, lean = 0) {
  for (let i = 0; i < layers; i++) {
    const z = zBase + i;
    ctx.save();
    ctx.translate(Math.round(x + Math.cos(angle) * z * lean),
                  Math.round(y - z * step + Math.sin(angle) * z * lean * squash));
    ctx.scale(1, squash);           // 斜视时压扁地面平面；俯视 squash = 1
    ctx.rotate(angle);
    ctx.drawImage(img, i * w, 0, w, h, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
}
// drawStack(ctx, lower, spec.lower.layers, 48, 48, x, y, moveAngle, lift, 1.0, 0.6, lean);
// drawStack(ctx, upper, spec.upper.layers, 48, 48, x, y, aimAngle, lift + spec.upper.mount_z, 1.0, 0.6, lean);
```

- **内部分辨率**：建议 480×270，整数倍放大到屏幕（×3 / ×4），全局 `imageSmoothingEnabled = false`，坐标一律 `Math.round`，不然像素会抖。
- **layerStep**：斜视 1.0 px / 层（预览图就是这个值，和 racing-demo 默认一致）；俯视 0–0.35；layerStep > 1 时每层要重复画 `ceil(step)` 次，否则层间会露缝。
- **视角切换**：俯视 `(squash 1, step 0.3)` ↔ 斜视 `(squash 0.6, step 1.0)`，0.4–0.6 s 缓动插值，所有实体共用同一组参数。
- **排序**：实体按世界 y（加上旋转后的偏移）从远到近画；同一台机甲始终先画完下盘再画上身（上身从 `mount_z` 开始，层号不重叠，不需要穿插）。
- **投影阴影**：黑色椭圆，alpha 0.42，半径约 19 px（机甲）/ 12 px（Ripper）/ 16 px（Bastion），先于本体画；跳跃时阴影留在地面，半径 × `(1 - lift/48)`，alpha × `(1 - lift/40)`。
- **外轮廓**：可以离屏渲染整台机甲后做 1 px 膨胀描边（颜色见 `spec.json → render.outline_color`），也可以只在俯视时开。
- **受击闪白**：受击后 2 帧（约 60 ms）把机甲画成纯白剪影（离屏 canvas + `globalCompositeOperation = 'source-atop'` 填 `#FFFFFF`），再加 1 帧红色 `#FF3B3B`，同时 2 px 屏幕抖动。敌机死亡：切片按层向外散开，学 racing-demo 的爆炸，再配上主角发光色的碎屑。
- **枪口火光**（3 帧：白芯 → 发光色 → 暗）：A `#FFF4CF → #FFA733 → #FF5A1F`；B `#EAFBFF → #5FD4FF → #2B7BFF`；C `#FFB3F1 → #FF2BD6 → #7A1CFF`。位置在 `points.muzzle_main`，跟上身朝向转。
- **尾焰**：起跳时背包和腿部喷口向后下方各喷 3 段颗粒：芯（tones.hi）→ 主色（tones.base）→ 外焰（同上面枪口火光的第三色），每帧长度随机 ±20%；机身前倾 `lean ≈ 0.12 px / 层`。
- **出场 / 复活**：沿用 racing-demo 的 Stack-up intro，切片从高处一层层落下拼成机甲，下盘先到，上身后到。

---

## 6. 文件清单

```
assets/
  ART_SPEC.md
  scripts/voxlib.py              体素建模、色阶烘焙、strip 导出、sprite-stack 预览渲染
  scripts/mecha_concepts.py      三套机甲的建模 + 导出 + 预览图（入口）
  mecha/concept_a_industrial/    lower_slices.png  upper_slices.png  spec.json
  mecha/concept_b_vanguard/      同上
  mecha/concept_c_cyber/         同上
  previews/concept_a_preview.png 俯视 / 侧面 / 起跳喷射 / 上下半身独立瞄准 / 8 朝向斜视 / 切片逐层 / 色板
  previews/concept_b_preview.png
  previews/concept_c_preview.png
  previews/mecha_concepts.png    三方案总览对比
```

改造型：编辑 `mecha_concepts.py` 里对应的 `concept_x()`（`box / cyl / line / hazard` 这些图元，坐标就是切片像素和层号），然后重跑脚本。腿部用 `Vol(..., zw=[...])` 按设计层拉伸，改 `zw` 就能调腿长，不用重画。

---

## 7. 与 `docs/mvp_spec.md`（机甲-策划）和 `assets/manifest.json`（机甲-开发）的对齐

本规范写到一半时，项目里出现了策划文档 `docs/mvp_spec.md` 和开发的 `src/` + `assets/manifest.json`。差异和处理方式：

| 项 | mvp_spec / 引擎 | 本美术包 | 处理 |
|---|---|---|---|
| 切片朝向 | mvp_spec §1.3 写「机头朝 −Y」；但引擎 `src/assets.js` 的 `facingDeg` 定义为「0 = 朝右 +x」 | 朝 **+x** | 引擎里填 `facingDeg: 0` 就能直接用；如果最后定为 −Y，脚本里把切片逆时针转 90° 即可（改一行） |
| 机甲尺寸 | 腿 40×40×20，上身 40×40×28（腿顶 z=20），总高 48 | 48×48；A 20+22=42，B / C 23+26=49 | 总高基本吻合。48 宽是为了装下两侧武器；碰撞仍用 mvp_spec 的直径 36 u |
| strip 排列 | horizontal、bottom-up | 相同 | 无需处理 |
| 挂点 | manifest 里的 `muzzles` 以轴心为原点 | `spec.json` 以切片左上为原点 | 换算：`[x-24, y-24, z]` |

manifest 写法示例（以 B 为例；开发确认后再改 manifest，美术这边没有动 manifest）：

```json
"player_legs":  { "src": "mecha/concept_b_vanguard/lower_slices.png", "sliceWidth": 48, "sliceHeight": 48, "sliceCount": 23, "frames": 1, "layout": "horizontal", "order": "bottom-up", "layerHeight": 1, "scale": 1, "facingDeg": 0 },
"player_torso": { "src": "mecha/concept_b_vanguard/upper_slices.png", "sliceWidth": 48, "sliceHeight": 48, "sliceCount": 26, "frames": 1, "layout": "horizontal", "order": "bottom-up", "layerHeight": 1, "scale": 1, "facingDeg": 0, "mountZ": 23, "muzzles": [[23, 14.5, 5.5], [12, -19.5, 3.5]] }
```

---

## 8. v0.1 交付：敌机 / 障碍物 / 特效（脚本 `scripts/v01_world_assets.py`）

重新生成：`python3 assets/scripts/v01_world_assets.py`（约 1 秒；会顺带读取 `mecha_concepts.py` 里的 VANGUARD-B 用来做比例对照）。三台主角机甲（A / B / C）全部接入 v0.1，默认 B，统一朝向 **+X**。

### 8.1 文件清单与尺寸
| 资产 | 文件 | 切片 | 层数 | 对应开发 manifest 条目 |
|---|---|---|---|---|
| Ripper 近战突进 | `enemies/ripper/slices.png`（同内容副本 `ripper_slices.png`）、`slices_telegraph.png`（传感核心换成红色）、`spec.json` | 24×24 | 16 | `stacks.ripper` → `expectedSrc: enemies/ripper/ripper_slices.png` |
| Bastion 底座 | `enemies/bastion/base_slices.png` | 32×32 | 10 | `stacks.bastion_base` |
| Bastion 炮塔 | `enemies/bastion/turret_slices.png`、`turret_slices_telegraph.png`、`spec.json`（`turretZOffset: 10`） | 32×32 | 18 | `stacks.bastion_turret` |
| 低矮掩体 | `obstacles/cover_low/slices.png`（160×24）、`module_32_slices.png`（32×24）、`slices_v.png`（24×160）、`spec.json`；副本放在 `obstacles/low_cover/low_cover_160_slices.png`、`low_cover_32_slices.png` | 见左 | 24 | `obstacles.wall` / `obstacles.sandbag` 的 expectedSrc |
| 高柱 | `obstacles/pillar_tall/slices.png`（8192×64）、`spec.json`；副本放在 `obstacles/pillar/pillar_slices.png` | 64×64 | 128 | `obstacles.pillar` 的 expectedSrc |
| 特效配色 | `vfx/vfx_palette.json` | — | — | — |
| 喷射尾焰 | `vfx/jetpack_flame_strip.png`：每帧 16×32，4 帧；三行依次为 A / B / C；火焰朝 +Y（向下），锚点 (8, 0) | | | |
| 落地冲击环 | `vfx/landing_ring_strip.png`：每帧 64×64，5 帧；三行 A / B / C；俯视圆环，绘制时 `scale(1, squash)`，锚点 (32, 32)；淡出靠像素抖动，不用半透明 | | | |
| 枪口火光 | `vfx/muzzle_flash_strip.png`：每帧 16×16，3 帧；四行依次为 A / B / C / 敌机；朝 +X，锚点 (0, 8) | | | |
| 预览 | `previews/v01_enemies_obstacles_preview.png` | | | |
| manifest 建议补丁 | `manifest.v01_art_patch.json`（**没有改 manifest.json**，只列出需要合并的 src / muzzles） | | | |

所有 PNG：水平条排列，第 0 层在最左，alpha 只有 0 / 255，最近邻缩放。

### 8.2 与 `src/assets.js` 的对接要点
1. **直接可用**：开发 manifest 里 `ripper / bastion_base / bastion_turret / sandbag / wall / pillar` 的 `expectedSrc`，路径和尺寸都已对上，把各条目的 `src` 改成对应的 expectedSrc 就会加载 PNG。`normalizeStrip()` 按 horizontal + bottom-up 处理，不用改代码。
2. **需要更新的挂点**（manifest 里现在是按旧草案估的数）：
   - `bastion_turret.muzzles` → `[[12, -3.75, 2.625], [12, 3.75, 2.625]]`。实际炮口在 (32, 11) / (32, 21)，炮塔内 z3.5，按 `[(x-16)·0.75, (y-16)·0.75, z·0.75]` 换算。
   - `ripper.muzzles` → `[[9, 0, 3.75]]`（钳爪尖在 x = 24）。
   - `bastion_turret.mountZ` = 10 × 0.75 = **7.5**，和现有值一致。
3. **缩放**：Ripper 和 Bastion 用 `scale 0.75`（世界直径 18 / 24，高 12 / 21，和 `config.js` 里的 radius 9 / 12、height 12 / 21 吻合）。主角皮肤是 `scale 0.5`，所以敌机像素会比主角粗 1.5 倍；如果想和主角像素完全一致，就改成 `scale 0.5`，同时把碰撞半径缩到 6 / 8。
4. **障碍物拉伸**：`obstacleStack()` 会把切片拉伸到实例的 w×d，并把切片层数映射到 h。掩体细节都放在边缘（倒角、两端斜纹、反光带、每 32 px 一道接缝），拉伸后仍然干净。南北向的掩体（d > w）建议改用 `slices_v.png`：引擎目前一种 type 只取一张图，需要在 obstacleStack 里按 `d > w` 选图。
5. **高柱 128 层**：引擎按 h = 64 只画 64 层，会每隔一层采样一次；美术上的肋条和箍带都 ≥ 2 层厚，不会丢细节。如果想画满 128 层，可以让障碍物也读取 `def.layerHeight`（0.5）。8192×64 的条图远小于各浏览器的 canvas 上限。
6. **高度关系**（引擎单位）：
   - VANGUARD-B 站立高 24.5，小跳顶点 48（jumpVz 270，重力 760）。
   - sandbag h16，跳得过；高柱 h64，跳不过。前提是喷射推力不把顶点推到 64 以上。
   - 想要「只挡腿」，把 `OBSTACLES.sandbag.h` 改成 12（策划的 24 u）。现在的 16 会连腰一起挡住，预览图里有对比。
7. **攻击前摇**：
   - Ripper（0.25 s）、Bastion（0.5 s）前摇时，换用 `*_telegraph.png`，或按 12 Hz 在普通版和 telegraph 版之间交替。
   - 受击闪白继续用 assets.js 现有的 `stack.flash`（source-in 白）。之后补 1 帧 `#FF3B3B` 红闪，参数在 `vfx_palette.json → hit_feedback`。
8. **配色常量**：`vfx_palette.json` 包含每台主角的枪口火光、弹道、尾焰、落地环、地面环、外轮廓色；敌方的前摇色、弹丸色（品红红系，避开主角的青 / 橙 / 蓝）、爆炸和碎片色板；环境色。key 用 A / B / C，再通过 `player.ids` 对应 manifest 的皮肤 id（`industrial_a` / `vanguard_b` / `cyber_c`）。


---

## 9. v0.2 · 6 部件模块化机甲（脚本 `scripts/v02_modular_assets.py` → `v02_parts.py` / `v02_props_hud.py`）

依据：`docs/v02_parts_loot_spec.md` §1.3 / §6.1，以及 `docs/parts_catalog.json`。24 个零件 ID、名称、`visual.colors` 和品质色全部按 catalog，没有自定 ID。

### 9.1 切片与挂点标准（本节为最终版本）
| 部件 | 画布 X×Y | pivot | z_base（相对上身合成条，单位为层） | 旋转 |
|---|---|---|---|---|
| legs | 48×48 | (24,24) | 0（悬浮腿整机再 + hoverZ） | 随移动方向 |
| torso | 48×48 | (24,24) | 0（= legs.mountLayer） | 随瞄准 |
| head | 16×16 | (8,8) 颈部 | **`sockets.head[2]` = 14**（不用 torso.layers，见 9.4-①） | 随瞄准 |
| backpack | 24×32 | (20,16) 贴背面 | back.z − pivotLayer = 5 − pivotLayer | 随瞄准 |
| arm（只画右手） | 32×24 | (8,12) 肩关节 | 8 − pivotLayer | 随瞄准 |
| 无人机 | 12×12 | (6,6) | 独立 stack（5 层） | 自由 |

- **标准挂点**：4 个身体全部使用 `shoulderR (26,35,8)`、`shoulderL (26,13,8)`、`head (27,24,14)`、`back (13,24,5)`。A 身体也用标准值，没有采用 catalog 的 `socketOverride` 37/11，原因见 9.4-③。
  - 接触面约定：身体在 y=35 / y=12 处有肩关节面，x=14 处有背板面，z=13 处有颈座（x22–29、y20–27）。
  - 手臂从局部 y=12 开始，背包在局部 x=20 处有贴合面，头在第 0 层有颈块。
- **上身合成条**：64×64，pivot (32,32)，scale 0.5，mountZ = legs.mountLayer × 0.5。部件像素换算到合成条坐标如下：
  - torso：`(x+8, y+8, z)`
  - head：`(x−8+27+8, y−8+24+8, z+14)`
  - backpack：`(x−20+13+8, y−16+24+8, z+5−pl)`
  - 右手：`(x−8+sx+8, y−12+sy+8, z+8−pl)`
  - 左手：同右手公式，但先把 `y` 换成 `23−y`，并使用 shoulderL。
  - 烘焙顺序为 backpack → torso → 左手 → 右手 → head，后画的覆盖先画的，对应策划 §1.3 的同层绘制顺序。
- **枪口换算到世界坐标**：`[(sx+ax−8−24)·0.5, (sy+ay′−12−24)·0.5, (8−pl+az)·0.5]`，其中右手 ay′ = ay，左手 ay′ = 23−ay。
  - 验算：B 右手脉冲步枪的局部 muzzle (29,15.5,5.5)、pl 8，换算得 `[11.5, 7.25, 2.75]`，与 v0.1 实测完全相同。
- 每个零件交付三份文件：`slices.png`（横向条，第 0 层在最左，每帧一行）、`emissive_mask.png`（同尺寸、同排列，白色 = 发光材质像素，供运行时品质调色）、`spec.json`（points、materials、frames 说明）。手臂额外交付 `left_check_slices.png`，即运行时镜像结果，用于校对。

### 9.2 A/B/C 拆件（像素级一致）
- 做法：在 `mecha_concepts.py` 的每个体素上加了部件标签（`Vol.t`，1 = 身体、2 = 头、3 = 背包、4 = 左手、5 = 右手）。整机 upper **先整体烘焙光照，再按标签拆分**，所以重新合成后颜色也完全一致。
  - 不传参数调用 `concept_*()` 时，输出与 v0.1 逐字节相同（已校验）。
  - v0.2 改动由 `concept_*(v02=True, f=帧)` 开启。
- 校验：A/B/C 默认配装按 9.1 的规则重新合成，和 v0.2 变体的 upper 对比，**像素差为 0**。
  - 与 v0.1 原稿的差异只出现在改动区域：A 536 体素（加特林、颈座），B 1192（导弹荚舱、翼、V 角），C 576（无人机舱、收刃帧）。
  - 合成好的参考条在 `parts/composites/{A,B,C}_upper_slices.png`。
- 3 处要求的外观改动：
  - A 重炮改为六管转管：保留原弹鼓，加黑色箍环，2 帧转管相位。防爆盾增加 f1 前推举盾帧。
  - B 小盾改为盾形 2×2 导弹荚舱：白壳蓝边，正面 4 个红色弹头，俯视可见 2 个红点。
  - C 背鳍改为凹槽里停靠的两架浮游无人机：f0 停靠，f1 离舱后露出空槽和品红对接灯。另交付 `drone_slices.png`（12×12×5）。光刃 f0 为收刃状态。
- 因画布尺寸被迫做的微调（已列入汇报）：
  - B 的 V 形推进翼翼尖向内收 4px：原翼展 y4–43 超出背包画布 24×32 能容纳的 y8–39。
  - B 头的 V 角尖向内收 1px：原 y15–32 超出头画布 16×16。
  - A 增加一层颈座（z13，x22–25，被头颈遮住）：原稿头与胸甲之间有 1 层空隙，不加的话其他头会悬空。
  - 3 小块体素（A 炮臂 x17 列、B/C 背包 x17–18 列）超出部件画布，已归给身体，像素不变。

### 9.3 零件清单（实际交付值；粗体 = 与 catalog 不同）
| id | 部位 | 风格 | 画布 | 层数（catalog→实际） | pivotLayer（catalog→实际） | 帧 | 关键点（局部 px） |
|---|---|---|---|---|---|---|---|
| `torso_bulwark_frame` | torso | A | 48×48 | 14→**18** |  | 1 | sockets=标准 |
| `head_bulwark_emp` | head | A | 16×16 | 7→**8** |  | 1 | [15.5, 7.5, 3.5] |
| `pack_bulwark_jet` | backpack | A | 24×32 | 14→**18** | 2 | 1 | [[10.5, 10.5, 2.5], [10.5, 20.5, 2.5]] |
| `arm_riot_shield` | arm | A | 32×24 | 14→**13** | 7→**8** | 2 | [17.5, 16.0, 6.0] |
| `arm_gatling` | arm | A | 32×24 | 12→**10** | 6 | 2 | [28.5, 16.0, 3.5] |
| `legs_bulwark_stabilizer` | legs | A | 48×48 | 20 | mountLayer 20 | 1 | [[12.5, 12, 7.5], [12.5, 35, 7.5]] |
| `torso_vanguard_core` | torso | B | 48×48 | 16 |  | 1 | sockets=标准 |
| `head_vanguard_scanner` | head | B | 16×16 | 9→**11** |  | 1 | [12.5, 7.5, 2.5] |
| `pack_vanguard_vector` | backpack | B | 24×32 | 13→**16** | 3 | 1 | [[13.5, 12.0, 4.0], [13.5, 20.0, 4.0], [8.5, 0.5, 11.5], [8.5, 31.5, 11.5]] |
| `arm_micro_missile` | arm | B | 32×24 | 12→**9** | 6 | 1 | [17.5, 19.5, 4.5] |
| `arm_pulse_rifle` | arm | B | 32×24 | 11→**10** | 6→**8** | 1 | [29.0, 15.5, 5.5] |
| `legs_vanguard_biped` | legs | B | 48×48 | 23 | mountLayer 23 | 1 | [[14.5, 13, 8.0], [14.5, 35, 8.0]] |
| `torso_wraith_shell` | torso | C | 48×48 | 14→**17** |  | 1 | sockets=标准 |
| `head_wraith_phantom` | head | C | 16×16 | 9→**10** |  | 1 | [13.5, 7.5, 3.0] |
| `pack_wraith_drones` | backpack | C | 24×32 | 12→**14** | 3 | 2 | [[10.5, 15.5, 6.5]] |
| `arm_hf_blade` | arm | C | 32×24 | 10→**8** | 5→**6** | 2 | [29.5, 14.5, 2.0] |
| `arm_lance_beam` | arm | C | 32×24 | 11→**8** | 6 | 1 | [26.0, 14.5, 2.5] |
| `legs_wraith_digitigrade` | legs | C | 48×48 | 23 | mountLayer 23 | 1 | [[9.5, 12, 13.0], [9.5, 35, 13.0]] |
| `legs_skimmer_hover` | legs | N | 48×48 | 18 | mountLayer 18 · hoverZ 3 | 1 | [[16, 16, 0], [16, 32, 0], [32, 16, 0], [32, 32, 0]] |
| `torso_reactor_core` | torso | N | 48×48 | 15 |  | 2 | sockets=标准 |
| `head_tactical_salvo` | head | N | 16×16 | 8 |  | 2 | [13.5, 8, 2.5] |
| `head_chrono_core` | head | N | 16×16 | 10 |  | 1 | [11.5, 8, 4.5] |
| `arm_scatter_cannon` | arm | A | 32×24 | 13→**9** | 6 | 1 | [24.5, 16.5, 3] |
| `pack_missile_nest` | backpack | N | 24×32 | 16 | 2 | 2 | [[8, 10, 3.5], [8, 21, 3.5]] |

- N 系列（6 件，仅掉落）：主色军工灰 `#4A5260` / `#2A2D33`，点缀色和发光色严格取自 catalog `visual.colors`（如 `#F6C431`、`#3EF2FF`、`#FF7A28`、`#7AF5FF`）。没有使用锈红、军绿主色，也没有使用 `#9BFF3A`。
  - 例外：`pack_missile_nest` 的副色按 catalog 使用 `#5F6B3A`，只用在侧板。
  - 7 把武器的俯视剪影互不相同：长细（步枪）、短粗方口（霰弹）、线圈（光束）、圆柱弹鼓加多管（加特林）、方盾带红点（导弹）、无枪口光刃、宽条纹盾。
- **拼装校验**（`parts/parts_standard.json → validation`）：4 身体 × 全部头、背包，以及 7 把武器左右手、所有帧，共 1088 组。
  - **悬空 0**：每个子部件都至少有 1 个面与身体接触。腿与身体的腰盘配合不受旋转影响。每个零件每帧都是单一 26 连通体。
  - 交叠：47 组有体素交叠，最多 130 体素（A 加特林装在 B 身体上时，弹鼓伸进 B 的肩甲）。按烘焙顺序由后画者覆盖，不会出现悬空或撕裂。

### 9.4 与策划规格的工程冲突与处理（需同步 机甲-策划 / 机甲-开发）
1. **头部 z_base**：A/B/C 原稿的头都从 z14 开始，但身体的肩甲、V 翼根部会高出头底，需要 16–18 层。所以头的 z_base 改为取 `torso.sockets.head[2]`（统一为 14），不再用 `torso.layers`。
2. **层数 / pivotLayer 超出 catalog**：见 9.3 表中粗体项。
   - 防爆盾、脉冲步枪原稿最低到 z0，pivotLayer 7/6 改为 8。光刃 5 改为 6，否则会出现负层。
   - A/C 背包的排气烟囱、无人机，以及 B 头的 V 角，使层数超出 §6.1 给出的上限。
3. **A 肩宽 override 37/11 没有采用**：A 原稿的手臂紧贴 y34/y13，肩关节面在 y35/y12。如果按 37/11，标准手臂装到 A 身体上会离开肩关节，形成 2px 悬空；按标准挂点才和原稿逐像素一致。
4. catalog 里的 muzzle、thruster 估值和实际美术有 1–8px 的偏差，以 manifest 中的 `muzzlePx`、`thrustersPx`、`eyePx` 为准。
5. legs 只交付 1 帧（静止），4 帧迈步属于 §6.1 的可选项，没有做。要做的话需要另排工期。
6. 补给舱 catalog 定为 24×24×18 / scale 0.75，按此交付；开发占位的 `loot.chest` 是 32×24，已改为 24×24。

## 10. v0.2 · 空投补给舱 / 品质特效 / HUD
- **空投补给舱** `props/crate/`：24×24×18，scale 0.75，pivot (12,12)。
  - 配色：枪灰 `#4A5260`，白色条纹 `#E8ECF2`，琥珀信标 `#FFC24A`（顶部和 +X 状态灯，属发光材质）。
  - 4 个状态：`intact`、`crack66`、`crack33`（裂纹加缺块）、`open`（空壳：顶盖炸飞、前板倒地、信标熄灭）。每个状态都附 `*_emissive_mask.png`。
  - `debris_palette.json` 为破碎碎片色板。减速伞（可选项）没有做。
- **品质掉落模块** `props/drop_module/<rarity>/`：16×16×12，scale 0.5。`qualities.json` 中的颜色直接取 catalog rarityTiers（common `#C9CED6`、rare `#3EA8FF`、epic `#B04BFF`、legendary `#FFB020`）。
- **品质光柱、地面光圈、悬浮光环** `vfx/rarity/`：每个条都是 4 行（品质）× 8 帧，1px = 1 世界单位。
  - `beam_strip.png`：12×104 每帧。2px 芯线，两侧用抖动像素模拟 alpha 0.3 的柔边。高度分别为 0 / 40 / 64 / 96，common 只有小火花，legendary 带上升粒子。
  - `ground_ring_strip.png`：44×44 每帧，半径 r12 / 14 / 16 / 18，1.2Hz 呼吸。
  - `hover_halo_strip.png`：28×28 每帧，旋转虚线。参数写在 `rarity_fx.json`。
- **HUD** `hud/`：
  - 6 个部位图标 `slot_*`（左右手互为镜像）、7 个武器图标 `weapon_*`，均为 24px 单色白剪影加 1px 深色描边，运行时着色。
  - 其他图标：`edge_arrow_18`、`overheat_16`、`lock_16`、`swap_24`（扳手 + 箭头）、`detached_12`、键位角标 `key_LMB` / `key_RMB` / `key_E` / `key_SHIFT`（3×5 像素字）。
  - `cd_sweep_36.png`：12 帧顺时针扇形遮罩。
  - 全部索引在 `hud_icons.json`。2px 品质描边由 HUD 代码绘制。

## 11. v0.2 · manifest.json 变更（v0.1 键全部保留，version 改为 2）
- `parts`：key 就是 catalog id，`_standard` 为 9.1 的标准、校验结果和偏差记录（loader 会跳过 `_` 开头的 key）。每项包含：
  - 切片：`src`、`emissiveMask`、`spec`、`sliceWidth/Height/Count`、`frames`、`pivot`、`pivotLayer`。
  - 腿：`mountLayer`、`hoverZ`、`mountZ`。
  - 身体：`sockets`，以及世界单位的 `attach`。
  - 手臂：`muzzlePx`、`muzzle`（世界单位，相对肩关节）、`leftCheckSrc`。
  - 背包：`thrustersPx`、`nozzles`；无人机舱另有 `droneStack`。
  - 头：`eyePx`。
- `partLoadouts`：A/B/C（catalog defaultLoadouts），以及 mix_1 到 mix_4。
- `loot`：
  - `chest` 改为补给舱 `intact`（24×24×18，0.75），新增 `chest_crack66`、`chest_crack33`、`chest_open`、`drop_<rarity>`、`_debrisPalette`。
  - 开发已有的 `core_<rarity>`、`qualities` 改为指向 `props/drop_module/*`，因为旧的 `props/loot/*` 已不存在。
- `vfx`：新增 `rarityFx`、`rarityBeam`、`groundRing`、`hoverHalo`。
- `hud`：新增，内容同 `hud/hud_icons.json`。
