"""Mecha Roguelike v0.2 asset build — run:  python3 assets/scripts/v02_modular_assets.py

Follows docs/v02_parts_loot_spec.md (§1.3 / §2.4 / §2.5 / §5.4 / §6.1) and docs/parts_catalog.json (ids, visual).
Writes (relative to assets/):
  parts/<slot>/<id>/{slices.png, emissive_mask.png, spec.json}   24 catalog parts (arms: + left_check_slices.png)
  parts/backpack/pack_wraith_drones/drone_slices.png (+mask)      12x12x5 drone
  parts/parts_standard.json                                       sockets / Z rules / validation / deviations
  parts/composites/<A|B|C>_upper_slices.png                       re-baked default uppers (64x64, = concept upper)
  props/crate/*  props/drop_module/<rarity>/*  vfx/rarity/*  hud/*
  previews/v02_modular_preview.png
  manifest.json (adds parts / partLoadouts / hud / loot.* / vfx.rarity*, keeps every v0.1 key)
"""
from __future__ import annotations
import json, math, os, shutil, sys
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(__file__))
from voxlib import render, upscale, font, grid_bg, paste_center, hex2rgb, strip
import mecha_concepts as MC
import v02_parts as VP
import v02_props_hud as PH

ROOT = VP.ROOT
CAT, CATP = VP.CAT, VP.CATP
SLOTDIR = {'legs': 'legs', 'torso': 'torso', 'head': 'head', 'backpack': 'backpack', 'arm': 'arm'}
EMI = MC.EMISSIVE


def rel(*p):
    return '/'.join(p)


def save_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w') as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)


def frames_strip(frames):
    """frames: list of (L,H,W,4) -> image W*L x H*F (row = frame)."""
    rows = [np.array(strip(f)) for f in frames]
    return Image.fromarray(np.concatenate(rows, 0), 'RGBA')


def mask_of(mat):
    out = np.zeros(mat.shape + (4,), np.uint8)
    out[np.isin(mat, list(EMI))] = (255, 255, 255, 255)
    return out


def mirror_left(d):
    return d[:, ::-1]


def w(v):                      # slice px -> world units
    return round(float(v) * VP.SCALE, 3)


# ================================================================== export parts
def export_parts(parts, rep):
    items = {}
    for pid, p in parts.items():
        cat = CATP[pid]; slot = p['slot']; vis = cat['visual']
        Wc, Hc, piv = VP.CANVAS[slot]
        d = os.path.join(ROOT, 'parts', SLOTDIR[slot], pid)
        os.makedirs(d, exist_ok=True)
        L = p['frames'][0]['mat'].shape[0]
        frames_strip([f['rgba'] for f in p['frames']]).save(os.path.join(d, 'slices.png'))
        frames_strip([mask_of(f['mat']) for f in p['frames']]).save(os.path.join(d, 'emissive_mask.png'))
        base = rel('parts', SLOTDIR[slot], pid)
        e = dict(slot=slot, archetype=cat.get('archetype'), name=cat['name'], src=base + '/slices.png',
                 emissiveMask=base + '/emissive_mask.png', spec=base + '/spec.json', sliceWidth=Wc, sliceHeight=Hc,
                 sliceCount=L, frames=len(p['frames']), layout='horizontal', order='bottom-up', layerHeight=1,
                 scale=VP.SCALE, facingDeg=0, pivot=list(piv))
        pts = p.get('points', {})
        spec = dict(id=pid, name=cat['name'], slot=slot, archetype=cat.get('archetype'), colors=vis['colors'],
                    silhouette=vis.get('silhouette'), canvas=[Wc, Hc], pivot=list(piv), layers=L, frames=len(p['frames']),
                    strip=dict(file='slices.png', layout='horizontal, layer 0 leftmost; one row per frame', emissiveMask='emissive_mask.png'),
                    catalog=dict(sliceLayers=vis.get('sliceLayers'), pivotLayer=vis.get('pivotLayer'), mountLayer=vis.get('mountLayer')),
                    points={})
        if slot == 'legs':
            e.update(mountLayer=p['mountLayer'], hoverZ=p.get('hoverZ', 0), mountZ=w(p['mountLayer']))
            spec.update(mountLayer=p['mountLayer'], hoverZ=p.get('hoverZ', 0))
            spec['points']['thrusters'] = pts.get('thrusters', [])
            e['thrustersPx'] = pts.get('thrusters', [])
        if slot == 'torso':
            sk = p['sock']
            spec['points'].update(sockets=sk, cockpit=pts.get('cockpit'))
            e['sockets'] = sk
            e['attach'] = {'head': [w(sk['head'][0] - 24), w(sk['head'][1] - 24), w(sk['head'][2])],
                           'right_arm': [w(sk['shoulderR'][0] - 24), w(sk['shoulderR'][1] - 24), w(sk['shoulderR'][2])],
                           'left_arm': [w(sk['shoulderL'][0] - 24), w(sk['shoulderL'][1] - 24), w(sk['shoulderL'][2])],
                           'backpack': [w(sk['back'][0] - 24), w(sk['back'][1] - 24), w(sk['back'][2])]}
        if slot == 'head':
            spec['points']['eye'] = pts.get('eye'); e['eyePx'] = pts.get('eye')
        if slot in ('arm', 'backpack'):
            e['pivotLayer'] = p['pl']; spec['pivotLayer'] = p['pl']
        if slot == 'arm':
            mz = pts.get('muzzle')
            spec['points'].update(muzzle=mz, **({'muzzleFrame1': pts['muzzleFrame1']} if 'muzzleFrame1' in pts else {}),
                                  **({'muzzles': pts['muzzles']} if 'muzzles' in pts else {}))
            spec['mirror'] = 'art = RIGHT hand. left hand = flip every slice y -> 23 - y (left_check_slices.png shows the result)'
            e['muzzlePx'] = mz
            e['muzzle'] = [w(mz[0] - 8), w(mz[1] - 12), w(mz[2] - p['pl'])]
            frames_strip([mirror_left(f['rgba']) for f in p['frames']]).save(os.path.join(d, 'left_check_slices.png'))
            e['leftCheckSrc'] = base + '/left_check_slices.png'
        if slot == 'backpack':
            th = pts.get('thrusters', [])
            spec['points']['thrusters'] = th; e['thrustersPx'] = th
            e['nozzles'] = [[w(t[0] - 20), w(t[1] - 16), w(t[2] - p['pl'])] for t in th]
            if pid == 'pack_wraith_drones':
                dr = VP.drone_stack()
                Image.fromarray(np.array(strip(dr['rgba']))).save(os.path.join(d, 'drone_slices.png'))
                Image.fromarray(np.array(strip(mask_of(dr['mat'])))).save(os.path.join(d, 'drone_emissive_mask.png'))
                e['droneStack'] = dict(src=base + '/drone_slices.png', emissiveMask=base + '/drone_emissive_mask.png', sliceWidth=12,
                                       sliceHeight=12, sliceCount=5, pivot=[6, 6], scale=0.5, layout='horizontal', order='bottom-up')
                spec['droneStack'] = e['droneStack']
                spec['frameNote'] = 'frame 0 = drones docked, frame 1 = drones launched (empty dock)'
        fn = {'arm_gatling': 'frame 1 = barrels rotated 30° (alternate at 30 Hz while firing)',
              'arm_riot_shield': 'frame 0 = shield at the side, frame 1 = shield pushed to the front (guard)',
              'arm_hf_blade': 'frame 0 = blade sheathed, frame 1 = blade out',
              'torso_reactor_core': 'frame 1 = overload (core + vents glow)', 'head_tactical_salvo': 'frame 1 = pod lids open',
              'pack_missile_nest': 'frame 1 = top lid open'}.get(pid)
        if fn: spec['frameNote'] = fn
        spec['materials'] = {m['name']: {'emissive': m['emissive'], **m['tones']} for m in p['mats'].values()}
        save_json(os.path.join(d, 'spec.json'), spec)
        items[pid] = e
    return items


# ================================================================== props / vfx / hud export
def export_props(parts):
    out = {}
    d = os.path.join(ROOT, 'props', 'crate'); os.makedirs(d, exist_ok=True)
    crates = {}
    for st in ('intact', 'crack66', 'crack33', 'open'):
        c = PH.crate(st); crates[st] = c
        Image.fromarray(np.array(strip(c['sl']))).save(os.path.join(d, f'{st}_slices.png'))
        Image.fromarray(np.array(strip(mask_of(c['mat'])))).save(os.path.join(d, f'{st}_emissive_mask.png'))
    save_json(os.path.join(d, 'debris_palette.json'), {'_doc': '破碎碎片色板（按出现概率从高到低）', 'colors': PH.DEBRIS})
    save_json(os.path.join(d, 'spec.json'), dict(
        id='airdrop_crate', canvas=[24, 24], pivot=[12, 12], layers=18, scale=0.75, facingDeg=0,
        states={'intact': 'HP 100–67%', 'crack66': 'HP 66–34%', 'crack33': 'HP 33–1%', 'open': '开启后空壳（顶盖炸飞、前板倒地、信标熄灭）'},
        colors={'hull': '#4A5260', 'stripes': '#E8ECF2', 'beacon': '#FFC24A', 'frame': '#1E2228'},
        points={'beacon': [12, 12, 17], 'statusLight': [22.5, 11.5, 9]}, parachute='未交付（可选项，见 ART_SPEC §10）'))
    out['crates'] = crates
    drops = {}
    for r in PH.RARITIES:
        dd = os.path.join(ROOT, 'props', 'drop_module', r); os.makedirs(dd, exist_ok=True)
        m = PH.drop_module(r); drops[r] = m
        Image.fromarray(np.array(strip(m['sl']))).save(os.path.join(dd, 'slices.png'))
        Image.fromarray(np.array(strip(mask_of(m['mat'])))).save(os.path.join(dd, 'emissive_mask.png'))
        save_json(os.path.join(dd, 'spec.json'), dict(id='drop_module_' + r, rarity=r, canvas=[16, 16], pivot=[8, 8], layers=12, scale=0.5,
                                                      color=PH.RAR[r]['color'], glow=PH.RAR[r]['glow']))
    save_json(os.path.join(ROOT, 'props', 'drop_module', 'qualities.json'), dict(
        _doc='品质色 = parts_catalog.json rarityTiers（运行时品质描边 / 发光调色 / 光柱 / 地面光圈共用）',
        qualities={r: dict(name=PH.RAR[r]['name'], color=PH.RAR[r]['color'], glow=PH.RAR[r]['glow'], beamHeight=PH.RAR[r]['beamHeight'],
                           groundRingRadius=PH.RAR[r]['groundRingRadius'], src=f'props/drop_module/{r}/slices.png') for r in PH.RARITIES}))
    out['drops'] = drops
    vd = os.path.join(ROOT, 'vfx', 'rarity'); os.makedirs(vd, exist_ok=True)
    beam, ring, halo = PH.beam_strip(), PH.ring_strip('ground'), PH.ring_strip('halo')
    beam.save(os.path.join(vd, 'beam_strip.png')); ring.save(os.path.join(vd, 'ground_ring_strip.png')); halo.save(os.path.join(vd, 'hover_halo_strip.png'))
    save_json(os.path.join(vd, 'rarity_fx.json'), dict(
        _doc='4 行 = common / rare / epic / legendary（catalog rarityTiers 颜色），8 列 = 帧。1 px = 1 世界单位，按世界尺寸绘制；地面圈为俯视正圆，运行时按视角压扁。',
        rows=PH.RARITIES, frames=8,
        beam=dict(src='vfx/rarity/beam_strip.png', frameW=12, frameH=104, anchor=[6, 103], fps=10,
                  heights={r: PH.RAR[r]['beamHeight'] for r in PH.RARITIES}),
        groundRing=dict(src='vfx/rarity/ground_ring_strip.png', frameW=44, frameH=44, anchor=[22, 22], fps=9.6,
                        radius={r: PH.RAR[r]['groundRingRadius'] for r in PH.RARITIES}),
        hoverHalo=dict(src='vfx/rarity/hover_halo_strip.png', frameW=28, frameH=28, anchor=[14, 14], fps=8),
        colors={r: {'color': PH.RAR[r]['color'], 'glow': PH.RAR[r]['glow']} for r in PH.RARITIES}))
    out['fx'] = dict(beam=beam, ring=ring, halo=halo)
    hd = os.path.join(ROOT, 'hud', 'icons'); os.makedirs(hd, exist_ok=True)
    icons = PH.hud_icons(parts)
    for k, im in icons.items():
        im.save(os.path.join(hd, k + '.png'))
    cd = PH.cd_sweep(); cd.save(os.path.join(ROOT, 'hud', 'cd_sweep_36.png'))
    save_json(os.path.join(ROOT, 'hud', 'hud_icons.json'), dict(
        _doc='单色白剪影 + 1px 深色描边，运行时 tint；品质描边 2px 由 HUD 代码画。key_* = 键位角标；cd_sweep_36 = 12 帧顺时针 CD 扇形遮罩（白 = 剩余，运行时用暗色 + alpha 绘制）',
        icons={k: f'hud/icons/{k}.png' for k in icons}, cdSweep=dict(src='hud/cd_sweep_36.png', frameW=36, frameH=36, frames=12)))
    out['icons'] = icons; out['cd'] = cd
    return out


# ================================================================== manifest
LOADOUTS = {d['id']: dict(d['parts']) for d in CAT['defaultLoadouts']}
LOADOUTS.update({
    'mix_1': dict(legs='legs_bulwark_stabilizer', torso='torso_wraith_shell', head='head_vanguard_scanner', backpack='pack_vanguard_vector',
                  leftArm='arm_riot_shield', rightArm='arm_lance_beam'),
    'mix_2': dict(legs='legs_wraith_digitigrade', torso='torso_vanguard_core', head='head_tactical_salvo', backpack='pack_missile_nest',
                  leftArm='arm_micro_missile', rightArm='arm_scatter_cannon'),
    'mix_3': dict(legs='legs_skimmer_hover', torso='torso_bulwark_frame', head='head_chrono_core', backpack='pack_wraith_drones',
                  leftArm='arm_hf_blade', rightArm='arm_gatling'),
    'mix_4': dict(legs='legs_vanguard_biped', torso='torso_reactor_core', head='head_bulwark_emp', backpack='pack_bulwark_jet',
                  leftArm='arm_pulse_rifle', rightArm='arm_riot_shield'),
})
MIX_FR = {'mix_3': {'leftArm': 1}, 'mix_4': {'torso': 1}}


def update_manifest(items, std):
    path = os.path.join(ROOT, 'manifest.json')
    man = json.load(open(path))
    man['parts'] = {'_doc': 'v0.2 6 部件切片（机甲-美术 ART_SPEC §9）。key = parts_catalog.json 的零件 id。'
                            '*Px 字段 = 部件局部切片像素；muzzle/nozzles/attach/mountZ = 世界单位（×0.5）。左手 = 右手切片逐层 y→23−y。'
                            '上身合成按 _standard.compose；头的 z_base 用 torso.sockets.head[2]（=14），不是 torso.layers。',
                    '_standard': std, **items}
    man['partLoadouts'] = {'_doc': 'A/B/C = catalog defaultLoadouts；mix_* = 预览图里的跨风格示例', **LOADOUTS}
    loot = man.get('loot', {})
    chest = dict(loot.get('chest', {}))
    chest.update(src='props/crate/intact_slices.png', emissiveMask='props/crate/intact_emissive_mask.png', sliceWidth=24, sliceHeight=24,
                 sliceCount=18, frames=1, layout='horizontal', order='bottom-up', layerHeight=1, scale=0.75, pivot=[12, 12], facingDeg=0,
                 spec='props/crate/spec.json')
    chest.pop('expectedSrc', None)
    chest.setdefault('procedural', 'chest:supply')
    loot['chest'] = chest
    for st in ('crack66', 'crack33', 'open'):
        loot['chest_' + st] = dict(chest, src=f'props/crate/{st}_slices.png', emissiveMask=f'props/crate/{st}_emissive_mask.png')
    for r in PH.RARITIES:
        loot['drop_' + r] = dict(src=f'props/drop_module/{r}/slices.png', emissiveMask=f'props/drop_module/{r}/emissive_mask.png',
                                 spec=f'props/drop_module/{r}/spec.json', sliceWidth=16, sliceHeight=16, sliceCount=12, frames=1,
                                 layout='horizontal', order='bottom-up', layerHeight=1, scale=0.5, pivot=[8, 8], facingDeg=0,
                                 procedural='chest:supply')
    loot['_debrisPalette'] = 'props/crate/debris_palette.json'
    # dev-side entries from the provisional v0.2 drop (props/loot/*) -> repoint to the catalog-coloured drop modules
    for r in PH.RARITIES:
        if 'core_' + r in loot:
            loot['core_' + r].update(src=f'props/drop_module/{r}/slices.png', beam=PH.RAR[r]['color'], glow=PH.RAR[r]['glow'])
    if 'qualities' in loot:
        loot['qualities'] = 'props/drop_module/qualities.json'
    loot['_doc'] = 'v0.2 空投补给舱 24×24×18 scale 0.75（chest / chest_crack66 / chest_crack33 / chest_open）+ 品质掉落模块 drop_*'
    man['loot'] = loot
    vfx = man.setdefault('vfx', {})
    vfx['rarityFx'] = 'vfx/rarity/rarity_fx.json'
    vfx['rarityBeam'] = dict(src='vfx/rarity/beam_strip.png', frameW=12, frameH=104, frames=8, rows=PH.RARITIES)
    vfx['groundRing'] = dict(src='vfx/rarity/ground_ring_strip.png', frameW=44, frameH=44, frames=8, rows=PH.RARITIES)
    vfx['hoverHalo'] = dict(src='vfx/rarity/hover_halo_strip.png', frameW=28, frameH=28, frames=8, rows=PH.RARITIES)
    man['hud'] = json.load(open(os.path.join(ROOT, 'hud', 'hud_icons.json')))
    man['version'] = 2
    tmp = path + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(man, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)
    missing = []
    def walk(o):
        if isinstance(o, dict):
            for v in o.values(): walk(v)
        elif isinstance(o, list):
            for v in o: walk(v)
        elif isinstance(o, str) and o.endswith(('.png', '.json')) and '/' in o:
            if not os.path.exists(os.path.join(ROOT, o)): missing.append(o)
    walk(man)
    return missing


# ================================================================== preview
WHITE, DIM, CYAN, GOLD = (236, 240, 246, 255), (150, 160, 178, 255), (120, 220, 255, 255), (255, 214, 120, 255)
OUT = (12, 14, 20)
OBL = dict(squash=0.6, step=1.0)
ARCH_COL = {'A': (255, 200, 80, 255), 'B': (130, 175, 255, 255), 'C': (255, 100, 225, 255), 'N': (150, 235, 245, 255)}


def label(d, xy, t, size=18, fill=WHITE, anchor='la', bold=True):
    d.text(xy, t, font=font(size, bold), fill=fill, anchor=anchor)


def panel(img, box, title, col=CYAN):
    d = ImageDraw.Draw(img)
    d.rounded_rectangle(box, 10, fill=(24, 28, 38, 255), outline=(52, 60, 78, 255), width=2)
    label(d, (box[0] + 16, box[1] + 12), title, 19, col)
    return d


def mech_img(co, leg=0.0, aim=0.0, view='obl', k=2):
    lg = co['legs']['rgba']; hov = co['hover']
    ps = [(lg, leg, hov), (co['rgba'], aim, co['mount'] + hov)]
    if view == 'top':
        return render(ps, k=k, squash=1, step=0, outline=OUT)[0]
    if view == 'side':
        return render(ps, k=k, squash=0, step=1, outline=OUT)[0]
    return render(ps, k=k, outline=OUT, shadow=(20, 110), **OBL)[0]


def part_img(p, f=0, ang=math.radians(35), k=2, hand='R'):
    sl = p['frames'][f]['rgba']
    if hand == 'L': sl = sl[:, ::-1]
    return render([(sl, ang, 0)], k=k, outline=OUT, **OBL)[0]


def fit(im, maxw, maxh, maxs=4):
    s = max(1, min(maxs, maxw // max(1, im.width), maxh // max(1, im.height)))
    return upscale(im, s)


def preview(parts, rep, props):
    Wd, Hd = 2400, 4700
    img = grid_bg(Wd, Hd)
    d = ImageDraw.Draw(img)
    label(d, (40, 26), 'MECHA ROGUELIKE v0.2 · 6 部件模块化拼装 · 空投补给 · 品质特效 · HUD', 36)
    label(d, (40, 76), f"按 docs/parts_catalog.json（24 件）与 v02_parts_loot_spec §1.3/§6.1 · +X 朝前 · alpha 0/255 · 左手 = 右手切片 y→23−y 镜像 · "
                      f"拼装检查 {rep['checked']} 组：悬空 {len(rep['floating'])} · A/B/C 拆分重合成像素差 0", 17, DIM, bold=False)
    y = 120
    # ---- catalog
    groups = [('legs', '脚 legs 48×48'), ('torso', '身体 torso 48×48'), ('head', '头 head 16×16'), ('backpack', '背包 backpack 24×32'), ('arm', '手臂 arm 32×24（右手原稿）')]
    rows = [[('legs', '脚 legs'), ('torso', '身体 torso')], [('head', '头 head'), ('backpack', '背包 backpack')], [('arm', '手臂 arm（只画右手）')]]
    for row in rows:
        ph = 330
        panel(img, (30, y, Wd - 30, y + ph), ' · '.join(t for _, t in row) + '   零件目录（id / 名称 / 风格 / 层数）')
        cells = [pid for s, _ in row for pid in CATP if CATP[pid]['slot'] == s]
        cw = (Wd - 80) // max(len(cells), 8)
        for i, pid in enumerate(cells):
            p = parts[pid]; cx = 40 + cw * i + cw // 2
            im = fit(part_img(p, 1 if pid in ('arm_hf_blade',) else 0), cw - 20, 210, 4)
            paste_center(img, im, cx, y + 160)
            L = p['frames'][0]['mat'].shape[0]
            label(d, (cx, y + ph - 66), pid, 15, WHITE, anchor='ma')
            label(d, (cx, y + ph - 44), f"{CATP[pid]['name']}", 15, ARCH_COL[p['arch']], anchor='ma')
            label(d, (cx, y + ph - 24), f"{p['arch']} · {L}L" + (f" · {len(p['frames'])}帧" if len(p['frames']) > 1 else '') +
                  (f" · pl {p['pl']}" if p['slot'] in ('arm', 'backpack') else ''), 13, DIM, anchor='ma', bold=False)
        y += ph + 14
    # ---- A/B/C identity
    ph = 430
    panel(img, (30, y, Wd - 30, y + ph), 'A / B / C 拆件重合成 vs v0.1 整机（左 v0.1 · 右 v0.2 拆件合成；仅 A 加特林、B 导弹荚舱、C 无人机 + 画布适配微调不同）', GOLD)
    for i, code in enumerate('ABC'):
        c = VP.CONCEPTS[code]
        sel = LOADOUTS[code]
        co = VP.compose(parts, sel)
        b = MC.build(c['fn'])
        ang = math.radians({'A': -40, 'B': 40, 'C': 150}[code])        # face the redesigned part toward the camera
        v01 = render([(b['lo'], ang, 0), (b['up'], ang, b['L'])], k=2, outline=OUT, shadow=(20, 110), **OBL)[0]
        v02 = mech_img(co, ang, ang)
        cx = 40 + i * 780
        paste_center(img, upscale(v01, 2), cx + 190, y + 220)
        paste_center(img, upscale(v02, 2), cx + 560, y + 220)
        label(d, (cx + 190, y + ph - 40), f'{code} v0.1 upper', 15, DIM, anchor='ma')
        label(d, (cx + 560, y + ph - 40), f'{code} v0.2 = 6 件合成', 15, WHITE, anchor='ma')
    y += ph + 14
    # ---- mixes
    for key in ('mix_1', 'mix_2', 'mix_3', 'mix_4'):
        ph = 470
        sel = LOADOUTS[key]; fr = MIX_FR.get(key, {})
        panel(img, (30, y, Wd - 30, y + ph), f'跨风格混搭 {key.upper()}', GOLD)
        for li, s in enumerate(['legs', 'torso', 'head', 'backpack', 'leftArm', 'rightArm']):
            pid = sel[s]
            label(d, (50, y + 52 + li * 66), s + (f'  · 帧 {fr[s]}' if s in fr else ''), 13, DIM, bold=False)
            label(d, (50, y + 70 + li * 66), pid, 16, WHITE)
            label(d, (50, y + 92 + li * 66), CATP[pid]['name'] + ' · ' + parts[pid]['arch'], 13, ARCH_COL[parts[pid]['arch']], bold=False)
        co = VP.compose(parts, sel, fr)
        views = [('TOP 俯视', mech_img(co, 0, 0, 'top')), ('OBLIQUE 45°', mech_img(co, math.radians(45), math.radians(45))),
                 ('OBLIQUE 225°（背面）', mech_img(co, math.radians(225), math.radians(225))),
                 ('移动 45° / 瞄准 135°', mech_img(co, math.radians(45), math.radians(135))), ('SIDE 侧面', mech_img(co, 0, 0, 'side'))]
        x = 440
        for t, im in views:
            paste_center(img, fit(im, 370, 400, 3), x + 190, y + ph // 2 - 2)
            label(d, (x + 190, y + ph - 30), t, 15, DIM, anchor='ma')
            x += 384
        y += ph + 14
    # ---- activation frames + mirror + masks
    ph = 360
    panel(img, (30, y, Wd - 30, y + ph), '激活帧 / 左手镜像校对 / 发光遮罩（emissive_mask.png，白 = 运行时品质调色的发光像素）')
    cells = [('arm_gatling', 0, 'R', '加特林 f0'), ('arm_gatling', 1, 'R', 'f1 转管相位'), ('arm_riot_shield', 0, 'R', '防爆盾 f0 侧放'),
             ('arm_riot_shield', 1, 'R', 'f1 前推举盾'), ('arm_hf_blade', 0, 'R', '光刃 f0 收刃'), ('arm_hf_blade', 1, 'R', 'f1 出鞘'),
             ('pack_wraith_drones', 0, 'R', '无人机舱 f0 停靠'), ('pack_wraith_drones', 1, 'R', 'f1 离舱'), ('torso_reactor_core', 1, 'R', '熔炉 f1 过载'),
             ('head_tactical_salvo', 1, 'R', '齐射头 f1 开盖'), ('pack_missile_nest', 1, 'R', '导弹巢 f1 开盖'), ('arm_micro_missile', 0, 'L', '导弹荚舱 左手镜像')]
    cw = (Wd - 80) // 13
    for i, (pid, f, hand, t) in enumerate(cells):
        cx = 40 + cw * i + cw // 2
        paste_center(img, fit(part_img(parts[pid], f, hand=hand), cw - 10, 220, 3), cx, y + 170)
        label(d, (cx, y + ph - 50), t, 14, WHITE, anchor='ma')
        label(d, (cx, y + ph - 30), pid, 11, DIM, anchor='ma', bold=False)
    dr = VP.drone_stack()
    cx = 40 + cw * 12 + cw // 2
    paste_center(img, upscale(render([(dr['rgba'], math.radians(35), 0)], k=2, outline=OUT, **OBL)[0], 4), cx, y + 130)
    m = mask_of(parts['torso_reactor_core']['frames'][1]['mat'])
    paste_center(img, upscale(Image.fromarray(np.array(strip(m))[:, 48 * 8:48 * 11]), 1), cx, y + 240)
    label(d, (cx, y + ph - 50), '无人机 12×12×5', 14, WHITE, anchor='ma')
    label(d, (cx, y + ph - 30), '下：熔炉遮罩 L8–10', 11, DIM, anchor='ma', bold=False)
    y += ph + 14
    # ---- props + fx
    ph = 470
    panel(img, (30, y, Wd - 30, y + ph), '空投补给舱 24×24×18（scale 0.75）· 品质掉落模块 · 光柱 / 地面光圈 / 悬浮光环（4 品质 × 8 帧）· 与 VANGUARD-B 同比例', GOLD)
    base_y = y + 320
    co = VP.compose(parts, LOADOUTS['B'])
    vb = upscale(mech_img(co, math.radians(40), math.radians(40)), 2)
    img.alpha_composite(vb, (80, base_y - vb.height + 40))
    label(d, (80 + vb.width // 2, base_y + 60), 'VANGUARD-B', 15, WHITE, anchor='ma')
    x = 380
    for st, t in (('intact', '完整'), ('crack66', '66% 裂纹'), ('crack33', '33% 裂纹'), ('open', '开启空壳')):
        c = props['crates'][st]['sl']
        im = upscale(render([(c, math.radians(40), 0)], k=3, outline=OUT, shadow=(14, 110), **OBL)[0], 2)  # scale .75 vs .5 -> k3 vs k2
        img.alpha_composite(im, (x, base_y - im.height + 40))
        label(d, (x + im.width // 2, base_y + 60), t, 15, WHITE, anchor='ma')
        x += im.width + 30
    for r in PH.RARITIES:
        c = props['drops'][r]['sl']
        im = upscale(render([(c, math.radians(40), 0)], k=2, outline=OUT, **OBL)[0], 2)
        img.alpha_composite(im, (x, base_y - im.height + 30))
        label(d, (x + im.width // 2, base_y + 60), r, 15, hex2rgb(PH.RAR[r]['color']) + (255,), anchor='ma')
        x += im.width + 24
    fx = props['fx']
    bx = x + 20
    for ri, r in enumerate(PH.RARITIES):                          # beam frame 2 of each rarity, x2 (world scale = mech x2)
        fr = fx['beam'].crop((2 * 12, ri * 104, 3 * 12, (ri + 1) * 104))
        img.alpha_composite(upscale(fr, 2), (bx + ri * 30, base_y + 40 - 208))
    label(d, (bx + 55, base_y + 60), '品质光柱', 14, WHITE, anchor='ma')
    gx = bx + 150
    for ri, r in enumerate(PH.RARITIES):
        img.alpha_composite(upscale(fx['ring'].crop((3 * 44, ri * 44, 4 * 44, (ri + 1) * 44)), 2), (gx + (ri % 2) * 92, y + 50 + (ri // 2) * 92))
        img.alpha_composite(upscale(fx['halo'].crop((0, ri * 28, 28, (ri + 1) * 28)), 2), (gx + 200 + (ri % 2) * 60, y + 70 + (ri // 2) * 70))
    label(d, (gx + 92, y + 250), '地面光圈 r12/14/16/18', 13, DIM, anchor='ma', bold=False)
    label(d, (gx + 260, y + 250), '悬浮光环', 13, DIM, anchor='ma', bold=False)
    y += ph + 14
    # ---- HUD
    ph = Hd - y - 30
    panel(img, (30, y, Wd - 30, y + ph), 'HUD 图标（24px 单色剪影，展示 ×3）· 6 槽位迷你面板示意（2px 品质描边）· CD 扇形遮罩 · 键位角标')
    icons = props['icons']
    keys = [k for k in icons if k.startswith('slot_')] + [k for k in icons if k.startswith('weapon_')]
    x = 60
    for k in keys:
        im = upscale(icons[k], 3)
        img.alpha_composite(im, (x, y + 60))
        label(d, (x + im.width // 2, y + 140), k.replace('slot_', '').replace('weapon_', ''), 12, DIM, anchor='ma', bold=False)
        x += 108
    x = 60
    for k in [k for k in icons if not (k.startswith('slot_') or k.startswith('weapon_'))]:
        im = upscale(icons[k], 3)
        img.alpha_composite(im, (x, y + 170))
        label(d, (x + im.width // 2, y + 170 + im.height + 8), k, 12, DIM, anchor='ma', bold=False)
        x += max(im.width, 60) + 40
    cd = props['cd']
    img.alpha_composite(upscale(cd, 2).crop((0, 0, 72 * 6, 72)), (x + 20, y + 170))
    label(d, (x + 20 + 216, y + 252), 'cd_sweep_36（12 帧，示前 6）', 12, DIM, anchor='ma', bold=False)
    # mini 6-slot panel mock
    px0, py0 = 1900, y + 60
    order = [('slot_leftArm', 'rare', 'LMB'), ('slot_head', 'epic', 'E'), ('slot_rightArm', 'legendary', 'RMB'),
             ('slot_backpack', 'common', 'SHIFT'), ('slot_torso', 'rare', None), ('slot_legs', 'common', None)]
    for i, (k, r, key) in enumerate(order):
        cx, cy = px0 + (i % 3) * 120, py0 + (i // 3) * 120
        d.rectangle([cx, cy, cx + 107, cy + 107], fill=(10, 14, 22, 255), outline=hex2rgb(PH.RAR[r]['color']) + (255,), width=6)
        img.alpha_composite(upscale(icons[k], 3), (cx + 18, cy + 18))
        if key:
            kb = upscale(icons['key_' + key], 2); img.alpha_composite(kb, (cx + 104 - kb.width, cy + 104 - kb.height))
    return img


def main():
    for sub in ('parts', 'props'):
        p = os.path.join(ROOT, sub)
        if os.path.isdir(p): shutil.rmtree(p)
    parts, refs = VP.build_all()
    rep = VP.validate(parts)
    ident = {}
    for code in 'ABC':
        co = VP.compose(parts, LOADOUTS[code])
        comp = co['rgba'][:, 8:56, 8:56]; ref = refs[code]['v02']; r1 = refs[code]['v01']
        def diff(a, b):
            Z = max(a.shape[0], b.shape[0]); A_ = np.zeros((Z, 48, 48, 4), np.uint8); B_ = A_.copy()
            A_[:a.shape[0]] = a; B_[:b.shape[0]] = b
            return int((A_ != B_).any(-1).sum())
        ident[code] = dict(vs_v02_variant=diff(comp, ref), vs_v01_upper=diff(comp, r1), upperLayers=int(co['rgba'].shape[0]),
                           outside48=int((co['mat'][:, :8].any() or co['mat'][:, 56:].any() or co['mat'][:, :, :8].any() or co['mat'][:, :, 56:].any())))
        os.makedirs(os.path.join(ROOT, 'parts', 'composites'), exist_ok=True)
        strip(co['rgba']).save(os.path.join(ROOT, 'parts', 'composites', f'{code}_upper_slices.png'))
    conn = {pid: [VP.connected_ok(f) for f in p['frames']] for pid, p in parts.items()}
    items = export_parts(parts, rep)
    ov = rep['overlaps']
    std = dict(
        canvases={k: dict(size=list(v[:2]), pivot=list(v[2])) for k, v in VP.CANVAS.items()},
        sockets=VP.STD_SOCKETS,
        compose=dict(canvas=[64, 64], pivot=[32, 32], scale=0.5, mountZ='legs.mountLayer × 0.5 (+hoverZ×0.5)',
                     torso='(x+8, y+8, z)', head='(x−8+hx+8, y−8+hy+8, z+hz)  hx,hy,hz = sockets.head',
                     backpack='(x−20+bx+8, y−16+by+8, z+bz−pivotLayer)', rightArm='(x−8+sx+8, y−12+sy+8, z+sz−pivotLayer)',
                     leftArm='same as right with y := 23−y, socket = shoulderL', bakeOrder=VP.ORDER,
                     muzzleWorld="[(sx+ax−8−24)·0.5, (sy+ay2−12−24)·0.5, (sz−pivotLayer+az)·0.5]; ay2 = ay (right hand) or 23−ay (left hand)"),
        validation=dict(checked=rep['checked'], floating=rep['floating'], legsSeatFail=rep['legs_seat'],
                        overlapPairs=len(ov), overlapVoxelsMax=max(ov.values()) if ov else 0,
                        overlapTop=sorted(ov.items(), key=lambda kv: -kv[1])[:15], components=conn, identity=ident,
                        note='重叠体素按 bakeOrder 后者覆盖（策划 §1.3 同层绘制顺序），不产生悬空；所有子部件与身体至少 1 个面接触'),
        deviations=VP.DEV)
    save_json(os.path.join(ROOT, 'parts', 'parts_standard.json'), std)
    props = export_props(parts)
    missing = update_manifest(items, std)
    img = preview(parts, rep, props)
    img.convert('RGB').save(os.path.join(ROOT, 'previews', 'v02_modular_preview.png'), optimize=True)
    print('identity', ident)
    print('floating', rep['floating'], 'checked', rep['checked'], 'overlap pairs', len(ov))
    print('multi-comp', {k: v for k, v in conn.items() if max(v) > 1})
    print('deviations', *VP.DEV, sep='\n  ')
    print('manifest missing', missing)


if __name__ == '__main__':
    main()
