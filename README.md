# MECHA ROGUE v0.2 · HTML5 Canvas Sprite-Stacking 6 部件模块化机甲肉鸽

零构建依赖（原生 HTML5 + ES Modules + CSS）。任何静态 HTTP 服务器或 GitHub Pages 都能直接跑，桌面和手机浏览器都支持。

## 本地运行

```bash
cd /workspace/mecha-roguelike
python3 -m http.server 8000      # 或 npx serve .
# 浏览器打开 http://localhost:8000/
```

> ES Modules 和 `fetch(manifest.json / parts_catalog.json)` 不能用 `file://` 打开，请用 HTTP 服务。

URL 参数（调试用）：
- `?loadout=A|B|C` 初始整套（默认 B，记忆在 localStorage `mecha.loadout`）
- `?crateFirst=5` 首个空投提前到 5 秒（默认按 catalog 为 25 秒）
- `?debug=1` 开放 N 键换皮肤
- `?catalog=docs/xxx.json` 换一份零件表
- `?manifest=assets/xxx.json` 换一份资产清单
- `?procedural=1` 忽略 PNG
- `?view=1|2|3` 初始视角
- `?touch=1|0` 强制显示或隐藏触屏控件
- `?seed=7` 场地种子

## 操作（HUD 上显示实际键位）

| 桌面 | 手机 |
|---|---|
| `WASD` 按镜头方向移动 · 鼠标瞄准 | 左摇杆移动 · 右摇杆瞄准（推过半自动开火 / 锁定 / 近身自动挥刀） |
| **LMB = 左手 · RMB = 右手**；`L` 切换联动（LMB 同时开两手远程） | `L` / `R` 手臂按钮（按住 = 持续 / 举盾） |
| `Space` 腿部跳跃（顶点 A 41.8 / B 48 / C 56）；喷射背包空中按住 = 推力（顶点 ≤ 72） | `JUMP` |
| `Shift` 背包技能：喷射 JET / 冲刺 DASH / 导弹巢 POD / 无人机集火 DRONE | `PACK` 按钮（外圈 = 能量，内扇区 = 冷却，颜色随背包） |
| `E`（或 `Q`）头部技能：扫描 / EMP / 诱饵 / 导弹齐射（按住锁定、松开发射）/ 时缓 | `SKILL` 按钮 |
| `C` 空中俯冲重击 | `SLAM` |
| `F` 拾取 / 换装（武器 → 右手）· `G` 武器 → 左手 · 滚轮切换拾取目标 | 开箱后弹出选择面板并暂停；`F`/`G` 换装，`Q` 丢弃，`Esc` 关闭后继续。地面零件仍用对比卡：武器显示「装左手 / 装右手」，其他部件显示「换装」 |
| `Z/X` 旋转镜头 · `V` / `1–3` 视角 · `M` 静音 · `P` 暂停 · 长按 `R` 1 秒重开 | 右上角按钮 |

## v0.2 功能

- **6 部件模块化机甲**：腿 / 躯干 / 头 / 左手 / 右手 / 背包。
  - 腿随移动方向转，上身 5 件随瞄准转。左右手各自有后坐、枪口闪光、热量 / 冷却。
  - 24 个零件、4 档品质、词条、A/B/C 预设全部来自 `docs/parts_catalog.json`；加载失败时使用内置的 `src/catalog_fallback.js`。
  - 7 种开火模式：连射、霰弹、光束、转管、锁定导弹、光刃三段连击（含格挡反击 / 空中下劈）、举盾 / 盾击。
  - 5 个头部技能，4 种背包（喷射 / 冲刺 / 导弹巢 / 激光无人机）。
  - 被动：熔炉过载、红线、锚定、护盾爆发、反冲板等。
- **真实美术拼装**（ART_SPEC §9）：`manifest.parts[catalogId]` 的切片按 `parts_standard.json` 的 compose 挂点实时拼装。
  - 拼装顺序：背包 → 躯干 → 左手 → 右手 → 头。左手由右手切片 y→23−y 镜像得到。上身 mountZ 取 legs.mountLayer × 0.5。
  - 每个零件按 bake 顺序和绝对层高逐层交错绘制，左右手按镜头远近排序；手臂绕肩关节摆动（刀光 / 举盾）。
  - 第 2 帧（举盾、转管、无人机离舱、齐射、过载）随状态切换。
  - 精良及以上品质用 `emissive_mask` 把发光材质染成品质色。
  - 枪口和推进口位置由同一套挂点公式算出，与 manifest 的 `attach + muzzle / nozzles` 一致。
- **空投补给舱**：首投 25 秒，之后每 35–45 秒一次，清波保底。开箱后战斗暂停并弹出零件选择，换装、丢弃或关闭后继续；未选择的零件留在地面。
  - 落点有警示圈，舱体从 z320 落下，落地有冲击和脉冲环。屏幕外有箭头指示（HUD 图标 `edge_arrow_18`）。
  - 舱体按 HP 显示 intact / crack66 / crack33，开启后留下 open 空壳 6 秒。射击打爆，或靠近停留 0.8 秒即可开启。
  - 掉落模块 `drop_<品质>` 弹跳落地，带品质光柱、地面光圈、悬浮光环（`vfx/rarity/*_strip.png`）和名称 · 品质标签。
  - 对比卡用绿色 ↑ / 红色 ↓ 标出属性升降，武器同时对比左右手。一键换装后外观、特效、音效立即更新，换下的部件留在地上（标记“已拆下”，60 秒）。
- **半透明分段 HUD**：玻璃面板 rgba(10,14,22,.42) + blur 6。
  - 护盾 / HP / 能量三条分段条：每 5 格一条粗线，白色残影 0.18 秒后追上，低血量时以 2 Hz 红色脉冲。
  - 6 槽位使用真实 HUD 图标：部位 `slot_*` 和武器 `weapon_*` 两套白色剪影，按品质着色。槽位带 2px 品质边框、键位角标图片（`key_LMB/RMB/E/SHIFT`）、冷却扇区、3px 热量条和过热图标，悬停显示属性浮窗。
  - 桌面 / 390×844 / 844×390 三种尺寸下，按钮、对比卡、换装按钮都不重叠（由 `tools/verify.py` 校验）。

## 文件接入现状

| 来源 | 文件 | 接入方式 |
|---|---|---|
| 策划 | `docs/parts_catalog.json` v0.2.0 | 直接 fetch，失败时用 `src/catalog_fallback.js`（`node tools/build_catalog_fallback.mjs` 重新生成） |
| 策划 | `docs/v02_parts_loot_spec.md` | HUD 配色 / 分段、键位、空投节奏、掉落规则、验收数值，全部按此实现 |
| 美术 | `assets/manifest.json` v2 → `parts`（24 个零件 + emissive + 无人机 `drone_slices.png`） | PNG 直接加载，并按 `_standard.compose` 拼装 |
| 美术 | `loot.chest / chest_crack66 / chest_crack33 / chest_open / drop_*` | PNG（24×24×18，scale 0.75；16×16×12） |
| 美术 | `vfx.rarityBeam / groundRing / hoverHalo` + `rarity_fx.json` | 按帧动画播放，每行对应一种品质 |
| 美术 | `hud.icons`（22 个）+ `cdSweep` | 槽位、武器图标、键位角标、过热、拆下、换装、屏幕边缘箭头 |
| 美术 | v0.1 敌机 / 障碍物 / 特效 | 保持 v0.1 的 PNG 接入 |
| 回退 | `stacks.player_* / heavy_*` | 美术未提供 src，沿用程序化切片（重甲精英敌机 + v0.1 旧皮肤兜底）；部件 PNG 缺失时用 `src/partmodels.js` 的程序化部件放进标准画布 |

## 目录结构（v0.2 新增 / 重写）

```
src/parts.js          catalog 加载、品质缩放（mul/soft/div）、词条、掉落权重、对比
src/loadout.js        6 部件 → 机体数值；外观拼装；头部技能；背包；防御 / 被动
src/weapons.js        7 种开火模式、左右手独立热量 / 冷却、导弹 / 光束 / 刀 / 盾
src/loot.js           空投节奏、开箱、掉落、拾取、换装
src/render_v02.js     6 部件逐层交错绘制、补给舱 4 态、品质光柱 / 地环 / 光环、边缘箭头
src/assets.js         manifest v2 加载：parts / emissive 着色 / 挂点 compose / 枪口公式 / HUD 图标 / rarity vfx
src/hud.js            分段条 canvas、6 槽位、对比卡、触屏按钮布局（JS 计算）
tools/verify.py       v0.2 无头验收（下文）
tools/compose_check.js  运行时拼装 vs 美术参考条逐像素比对
previews/             v02-01 … v02-06；v0.1 截图移至 previews/v01/
```

## 渲染架构（参考 sprite-stack-car / racing-demo）

- **低分辨率内部画布 + 最近邻放大**：短边约 340 像素，`image-rendering: pixelated`。像素感统一，手机也跑得动（沿用赛车 demo 的 “Pixel size” 思路）。
- **统一相机模型**：投影公式为 `screen = o + S(zoom, zoom·squash)·R(-yaw)·(p - cam) - z·spacing·zoom·ŷ`。三种视角只是 `yaw / squash / spacing / zoom / anchorY / lookAhead` 这几个参数不同，切换时逐项指数插值，大约 0.5 秒收敛。
- **切片堆叠**：每层切片用一个 `setTransform(a,b,c,d,e,f)` 和一次 `drawImage` 画出，沿屏幕竖轴（相机垂直轴）偏移 `layerHeight·spacing·zoom`。层距超过 1 像素时自动补画中间层，近景也不会出现缝隙。
- **地面**：整张场地烘焙成一张纹理（钢板、铆钉、油渍、静态接触阴影），每帧用一次仿射 `drawImage` 画出。焦痕直接画进这张纹理，永久保留。
- **深度排序**：障碍物、机甲、子弹、粒子统一按相机空间 `ry` 排序。对动态物体再加一层障碍物约束：在障碍物顶上就画在它之后；按最近点判断在障碍物前面还是后面，夹在对应区间里。长障碍物切成 48 单位以内的段。机甲绕到墙后、站上箱顶、飞越掩体时，前后遮挡关系都正确。
- **双层机甲**：下半身按移动方向旋转，带 4 帧迈步和上下起伏；上半身按瞄准方向独立旋转，装在 `mountZ` 高度，开火时沿炮管反方向后坐，枪口有火光。
- **阴影**：投到脚下最高的可站立表面上（地面或障碍物顶部），随高度缩小、变淡。

## 验证

```bash
/workspace/pwvenv/bin/python tools/verify.py    # 在 127.0.0.1:8777 起临时服务，结束后自动关闭
```

脚本校验以下 14 项，全部通过时退出码为 0：

- 0 console error / warning / pageerror，0 失败请求；
- v0.2 PNG 全部真实加载；
- A/B/C 运行时拼装与美术参考条逐像素一致；
- 跨风格挂点全部有面接触（0 悬空）；
- A/B/C 的 HP / 速度；
- 跳跃顶点；
- 喷射上限 72；
- 7 种开火模式；
- LMB / RMB 分手和联动；
- 5 个头部技能；
- 3 种以上背包模式；
- 空投 → 裂纹 → 开箱 → 对比 → G / F 换装；
- 手机竖屏和横屏无重叠；
- 多点触控：双摇杆 + 第三指 JUMP / PACK / SKILL / ARM，以及装左手 / 换装按钮。

结束后输出截图：

- `v02-01-hud-combat`：混搭机甲 + 真实图标 HUD；
- `v02-02-chest-loot-compare`：补给舱各状态 + 品质光柱 + 对比卡；
- `v02-03-weapons-skills`：光束 + 导弹 + EMP + 导弹巢；
- `v02-04-mobile-portrait`；
- `v02-05-mobile-landscape`；
- `v02-06-mech-mix-closeup`：A/B/C + 3 套跨风格混搭，按品质着色。
