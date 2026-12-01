# MECHA ROGUE · HTML5 Canvas Sprite-Stacking 机甲肉鸽 MVP

零构建依赖（原生 HTML5 + ES Modules + CSS）。任何静态 HTTP 服务器或 GitHub Pages 都能直接跑，桌面和手机浏览器都支持。

## 本地运行

```bash
cd /workspace/mecha-roguelike
python3 -m http.server 8000      # 或 npx serve .
# 浏览器打开 http://localhost:8000/
```

> ES Modules 和 `fetch(manifest.json)` 不能用 `file://` 打开，请用 HTTP 服务。

URL 参数（调试用）：`?skin=vanguard_b|industrial_a|cyber_c|procedural` 机体皮肤 · `?view=1|2|3` 初始视角 · `?touch=1|0` 强制显示或隐藏触屏控件 · `?procedural=1` 忽略 PNG，强制用程序化切片 · `?manifest=assets/xxx.json` 换一份资产清单 · `?seed=7` 场地种子 · `?res=340` 内部分辨率（短边像素数）。

## 操作

| 桌面 | 手机 |
|---|---|
| `WASD` / 方向键：按镜头方向移动 | 左摇杆：移动 |
| 鼠标：瞄准（上半身独立转向） | 右摇杆：瞄准，推出即自动连射（带 25° 辅助瞄准） |
| 左键：机炮连射 | — |
| `Space`：喷射起跳；空中按住 = 持续推力（耗 JET） | `JUMP` 按钮（按住 = 推力） |
| `V` 循环视角，`1/2/3` 直接切换，右上角有按钮 | 🎥 按钮 |
| `Q/E` 旋转镜头（跟拍视角下按住可连续旋转） | ⟲ ⟳ 按钮 |
| `M` 静音 · `R` 重开 | 右上角 🔊 / 阵亡面板的重开按钮 |
| 右上角 `🤖 机体`：循环切换玩家机体皮肤（重载页面） | 同左 |

检测到触屏时自动显示触屏控件，右上角 `🎮 触屏` 可手动开关。

## 目录结构

```
index.html            页面与 HUD/触屏 DOM
css/style.css         HUD、触屏摇杆、移动端适配（safe-area、禁双击缩放/长按菜单）
src/main.js           入口：加载资产 → 自适应低分辨率画布 → 主循环；暴露 window.MECHA 调试接口
src/config.js         ★ 策划可调参数：玩家/敌人/障碍物高度/视角预设/打击感时长
src/assets.js         ★ 数据驱动资产加载器：manifest → PNG 切片条规范化 → 失败回退程序化；受击闪白切片缓存
src/procedural.js     程序化像素风切片生成器（体素图元 → 逐层光栅化 + 侧面渐暗 + 内描边）
src/camera.js         相机：yaw / squash / spacing / zoom 三视角平滑插值、方向性弹簧震屏、投影/反投影
src/renderer.js       渲染：地面烘焙纹理仿射绘制、切片堆叠、深度排序 + 障碍物遮挡约束、阴影、粒子
src/world.js          场地生成、障碍物（带高度 h）、空间网格、圆-矩形滑行碰撞、表面高度查询
src/game.js           战斗循环：玩家、喷射跳跃、子弹 z 高度、3 种敌人 AI、波次、连击、顿帧/击退/震屏
src/input.js          键鼠 + 触屏双摇杆（屏幕空间方向，由相机换算到世界）
src/audio.js          纯 Web Audio 程序化音效
src/hud.js            DOM HUD（只在数值变化时写 DOM）
assets/manifest.json  ★ 资产清单（美术替换入口）
assets/art/           ★ 美术 PNG 放这里
assets/reference/     程序化切片导出的 PNG 参考模板（尺寸/朝向/层序示例）
assets/manifest.pngtest.json  用 reference/ 里的 PNG 测试 PNG 加载链路
tools/verify.py       无头浏览器验证（Playwright + 系统 Chrome），生成 previews/01–06
tools/export_reference.py  重新导出 assets/reference/*.png
previews/             截图 01-combat-iso … 06-mobile-landscape
```

## 渲染架构（参考 sprite-stack-car / racing-demo）

- **低分辨率内部画布 + 最近邻放大**：短边约 340 像素，`image-rendering: pixelated`。像素感统一，手机也跑得动（沿用赛车 demo 的 “Pixel size” 思路）。
- **统一相机模型**：投影公式为 `screen = o + S(zoom, zoom·squash)·R(-yaw)·(p - cam) - z·spacing·zoom·ŷ`。三种视角只是 `yaw / squash / spacing / zoom / anchorY / lookAhead` 这几个参数不同，切换时逐项指数插值，大约 0.5 秒收敛。
- **切片堆叠**：每层切片用一个 `setTransform(a,b,c,d,e,f)` 和一次 `drawImage` 画出，沿屏幕竖轴（相机垂直轴）偏移 `layerHeight·spacing·zoom`。层距超过 1 像素时自动补画中间层，近景也不会出现缝隙。
- **地面**：整张场地烘焙成一张纹理（钢板、铆钉、油渍、静态接触阴影），每帧用一次仿射 `drawImage` 画出。焦痕直接画进这张纹理，永久保留。
- **深度排序**：障碍物、机甲、子弹、粒子统一按相机空间 `ry` 排序。对动态物体再加一层障碍物约束：在障碍物顶上就画在它之后；按最近点判断在障碍物前面还是后面，夹在对应区间里。长障碍物切成 48 单位以内的段。机甲绕到墙后、站上箱顶、飞越掩体时，前后遮挡关系都正确。
- **双层机甲**：下半身按移动方向旋转，带 4 帧迈步和上下起伏；上半身按瞄准方向独立旋转，装在 `mountZ` 高度，开火时沿炮管反方向后坐，枪口有火光。
- **阴影**：投到脚下最高的可站立表面上（地面或障碍物顶部），随高度缩小、变淡。

## 已实现玩法

- 喷射跳跃：真实 `z / vz / gravity`；起跳时有冲击环和烟尘；空中按住 Space 持续推力（消耗 JET，落地回复），背部推进器向下喷尾焰。
- 越障：`z ≥ h` 后可以越过障碍物，也能落在沙袋、箱子、集装箱顶上。落下速度超过 `slamMinVz` 触发**落地重击**：环形震荡波造成伤害和击退，小型敌人会被掀起，同时有烟尘、碎屑、焦痕、震屏和顿帧。
- 子弹 z 高度：子弹带 `vz`，从枪口高度飞向瞄准点的胸口高度。`z < h` 时被障碍物拦截并炸出金属火花。站在地面打不穿沙袋（h = 16，枪口 z ≈ 12），跳高后向下射击可以越过矮掩体。
- 打击感：顿帧（击杀 45ms / 重装击杀 65ms / 暴击 30ms / 落地 55ms / 受击 40ms）；方向性弹簧震屏（开火反方向、受击方向）+ 创伤随机震动；击退（按质量换算）；受击闪白（纯白切片叠层）；旋转黄铜弹壳（Z 抛物线 + 落地弹跳和叮当声）；枪口火花、命中火星、爆炸火球、烟雾、碎块、地面焦痕；`CRIT` 和 `N COMBO` 飘字。
- 敌人：**突击侦察机**（快速、走之字逼近、撞击）；**狙击炮台机**（保持 210–330 距离，红色激光预警约 1.15 秒后发射高速弹）；**重装压制机甲**（24 HP、质量 3.2、三连发散射、近身踩踏震荡）。敌人从空中空投落地，落点有红圈预警。
- 波次递增，波间回血 15、补满 JET；HUD 显示 HP、JET、ALT 高度、波次、击杀、得分、连击；阵亡后按 R 或按钮一键重开（换新场地）。
- 音效：机炮、喷射、持续推力、落地重击、命中金属脆响、弹壳叮当、敌人开火/蓄力、爆炸、玩家受击、波次提示，全部由 Web Audio 合成，带静音开关（会记住设置）。

## 协作者资产接入现状（v0.1 全美术版，2026-12-01）

| 资源 | 状态 | 文件 |
|---|---|---|
| 主角 A / B / C（上下半身独立旋转，B 默认，+X 朝向） | ✅ PNG | `assets/mecha/concept_{a_industrial,b_vanguard,c_cyber}/{lower,upper}_slices.png` |
| ripper（近战扑击） | ✅ PNG + telegraph | `assets/enemies/ripper/slices.png` / `slices_telegraph.png`，muzzles `[[9,0,3.75]]` |
| bastion（远程三连发） | ✅ PNG + telegraph | `assets/enemies/bastion/base_slices.png`、`turret_slices.png` / `turret_slices_telegraph.png`，mountZ 7.5，双炮口 |
| cover_low（矮掩体/墙） | ✅ PNG | 东西向 `slices.png`；d > w 自动用 `slices_v.png`；短沙袋用 `module_32_slices.png` |
| pillar_tall（64×64×128） | ✅ PNG | `assets/obstacles/pillar_tall/slices.png`，layerHeight 0.5 → 128 层 |
| VFX：尾焰 / 落地环 / 枪口火光 + 配色 | ✅ PNG + JSON | `assets/vfx/*_strip.png`、`vfx_palette.json`（按 skins.*.vfxRow 取 A/B/C 行，敌方枪口第 4 行） |
| heavy 精英、crate、container、procedural 皮肤 | ⚙️ 程序化 | `src/procedural.js`（美术到位后在 manifest 填 src 即可） |

- 攻击前摇：ripper 0.25s / bastion 0.5s，12Hz 在普通切片与 telegraph 切片间交替；受击：纯白 ~33ms → 1 帧 `#FF3B3B`。
- 玩家子弹 / 尾焰粒子 / 落地环颜色取 `vfx_palette.player.<A|B|C>`；敌弹 `#FF3B7A`、heavy `#FF7A28`；残骸色取 `explosion.debris_*`。
- 世界尺度约为 mvp_spec 的一半：主角 scale 0.5、敌人 0.75；沙袋 h16（美术建议 12，保留 16 以维持“z12 子弹被挡 / z30 越过”的掩体判定）。

## v0.1 新增
- **SLAM 空中俯冲**（C / 触屏 SLAM）：z ≥ 14 且 JET ≥ 15 才触发，空中控制 0.5；落地 118 半径冲击波 + 击飞 + hitstop + 焦痕裂纹 + 专属音效；地面按下只提示“先起跳再 SLAM”。
- **默认斜 45° Isometric**；V/1/2/3 切视角，Q/E 旋转，N / 🤖 MECH 切机体（存 localStorage，可 `?skin=cyber_c`）。
- **移动端**：100dvh + viewport-fit=cover，全面禁止缩放/滚动/长按；自动识别触屏（`?touch=1/0` 或“触屏”按钮强制）；左摇杆移动、右摇杆瞄准自动开火、JUMP（按住悬停）/ SLAM（空中可用时高亮）/ VIEW / MECH；按 pointerId 多点触控。
- 截图：`previews/01-combat-iso.png` … `06-mobile-landscape.png`（`tools/verify.py` 自动生成）。

## 给 机甲-美术：Sprite-Stacking 切片替换规范

1. **坐标与朝向**：每层是一张**俯视**切片。默认机头/炮口朝**右（+x）**。如果你画的是朝上，在 manifest 里设 `"facingDeg": -90`。旋转枢轴默认取切片中心，可用 `"pivot": [x, y]` 覆盖。
2. **层序**：第 0 层是**最底层**（贴地）。`"order": "bottom-up"`（默认）或 `"top-down"`。
3. **排列**：`"layout": "horizontal"` 表示各层从左到右排成一行；`"vertical"` 表示从上到下排成一列。有多帧时（如腿部 4 帧迈步），帧沿另一个方向排列：横向布局时每帧占一行，纵向布局时每帧占一列。
4. **必填字段**：`sliceWidth`、`sliceHeight`（单层像素尺寸）、`sliceCount`（层数）、`frames`（默认 1）。
5. **尺度**：默认 1 切片像素 = 1 世界单位，每层厚 1 单位。如果用高分辨率作画（比如 2 倍），设 `"scale": 0.5`。层厚不同时设 `"layerHeight"`。玩家机甲参考尺寸：腿 28×28×11 层，躯干 34×34×13 层，总高约 22 单位。
6. **挂点**：上半身的 `mountZ`（装在下半身上方的高度）和 `muzzles: [[前, 侧, 高], ...]`（相对枢轴的炮口位置，单位为世界单位，侧向 +y 为右侧）决定炮口火光、子弹起点和抛壳位置。
7. **替换方法**：玩家机体最简单的办法是在 `skins` 里新增一套（参考 `vanguard_b`），用 `?skin=<id>` 预览。其他资产：把 PNG 放到 `assets/art/`，把 manifest 里对应条目的 `"src": null` 改成 `"src": "art/xxx.png"`。加载失败时会自动回退程序化切片，控制台会给出警告，游戏照常运行。受击闪白层自动生成，不用另画。
8. **障碍物**：`manifest.obstacles.<type>` 同样可以填 `src`。切片会被拉伸到障碍物实际的 w×d，层数按比例映射到高度 h。高度 h 由策划在 `config.js` 的 `OBSTACLES` 里定（目前沙袋 16、掩体箱 22、集装箱 34、掩体墙 52、高柱 64）。
9. **模板**：`assets/reference/*.png` 是当前程序化切片导出的横向条，可直接当尺寸、朝向和层序模板。
10. **自检**：改完运行 `/workspace/pwvenv/bin/python tools/verify.py`，结果里的 `assets` 应显示 `xxx: PNG art/xxx.png`。

## 给 机甲-策划：数据接口

- `src/config.js`：`PLAYER`（移速、跳跃、推力、能量、射速、弹速、重击阈值）、`ENEMIES`（HP、速度、质量、射程、蓄力、伤害、对应资产名）、`OBSTACLES`（高度 h）、`VIEWS`（三视角参数）、`FEEL`（顿帧时长、暴击率）。
- 波次公式在 `game.js → startWave(n)`：侦察机 `2+n`，狙击机 `1+⌊(n-1)/2⌋`，重装机 `⌊(n+1)/3⌋`（第 1 波额外 1 台）。
- 新增敌人：在 `ENEMIES` 加一条，在 manifest 加对应 stack，在 `updateEnemy` 加一个行为分支。
- 后续计划在 `config.js` 旁增加 `data/*.json`（升级/掉落/肉鸽遗物），由策划维护。

## 验证

```bash
/workspace/pwvenv/bin/python tools/verify.py   # 启动临时 HTTP 服务 → 无头 Chrome → 检查 console/pageerror → 截图 → 关闭服务
```

脚本使用系统里的 `/usr/bin/google-chrome`（可用环境变量 `CHROME=` 覆盖），不需要 `playwright install`。

## 待对齐（开发 ↔ 策划 / 美术）

1. 世界尺度：采用策划的 48 u 机甲基线，还是保留本 MVP 的半尺度（见上文）。
2. 切片朝向：策划 spec §1.3 写的是 −Y，美术和引擎都按 +x 做。建议定为 +x（`facingDeg` 可兼容其他朝向）。
3. 敌人阵容：策划 v0.1 是追击型 + 射击型 + 静态靶，本 MVP 是侦察机 + 狙击炮台 + 重装机。参数名映射：`chaser↔scout`、`shooter↔sniper`。
4. 腿部迈步帧：美术切片目前是 1 帧（引擎用上下起伏代替）。引擎已支持 `frames: N`，每帧占一行。
5. 敌人 / 障碍物正式美术：同样填 manifest 的 `stacks.<name>.src` / `obstacles.<type>.src`。
