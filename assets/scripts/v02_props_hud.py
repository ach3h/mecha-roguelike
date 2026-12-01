"""v0.2 props / VFX / HUD assets (spec §2.4, §2.5, §5.4, §6.1-5..7)."""
from __future__ import annotations
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(__file__))
from voxlib import Vol, make_tones, bake, hex2rgb
from mecha_concepts import P, S, F, A, A2, M, E, T, G, N, MAT_KEYS, EMISSIVE
import v02_parts as VP

CAT = VP.CAT
RAR = {r['id']: r for r in CAT['rarityTiers']}
RARITIES = ['common', 'rare', 'epic', 'legendary']


def mats(pal, v):
    used = set(np.unique(v.m).tolist())
    return {mid: {'name': MAT_KEYS[mid], 'emissive': mid in EMISSIVE, 'tones': make_tones(b, emissive=mid in EMISSIVE, hi=h)}
            for mid, (b, h) in pal.items() if mid in used}


# ------------------------------------------------------------------ air-drop supply pod 24x24x18, scale 0.75
CRATE_PAL = {P: ('#4A5260', '#6A7486'), S: ('#E8ECF2', '#FFFFFF'), F: ('#1E2228', '#2E333C'), M: ('#7A808A', None),
             E: ('#FFC24A', '#FFF0C0'), A: ('#8A6A2A', None), G: ('#0C0E12', None)}
DEBRIS = ['#4A5260', '#6A7486', '#2E333C', '#E8ECF2', '#FFC24A', '#7A808A']


def crate(state):
    """state: intact | crack66 | crack33 | open"""
    v = Vol(24, 24, 18)
    v.box(1, 22, 1, 22, 0, 1, F)                                  # landing skid
    v.box(2, 21, 2, 21, 2, 13, P)                                 # gun-metal hull
    for (x, y) in ((2, 2), (2, 20), (20, 2), (20, 20)):
        v.box(x, x + 1, y, y + 1, 2, 13, F)                       # corner rails
    v.paint(2, 21, 2, 21, 6, 7, S)                                # white band
    for x0 in (6, 15):
        v.paint(x0, x0 + 2, 2, 21, 2, 13, S)                      # white vertical stripes (all faces)
        v.paint(2, 21, x0, x0 + 2, 2, 13, S)
    v.box(3, 20, 3, 20, 14, 15, P); v.paint(3, 20, 3, 20, 15, 15, M)   # top cap
    v.box(10, 13, 10, 13, 16, 16, F)
    v.cyl(12, 12, 1.6, 16, 17, E if state != 'open' else A)      # amber beacon (dead when open)
    v.box(22, 22, 10, 13, 8, 10, F); v.box(22, 22, 11, 12, 9, 9, E if state != 'open' else A)   # +X status light
    rng = np.random.default_rng({'intact': 1, 'crack66': 2, 'crack33': 3, 'open': 4}[state])
    def crack(n, length):
        for _ in range(n):
            face = rng.integers(4); z = int(rng.integers(3, 12)); u = int(rng.integers(4, 19))
            for k in range(length):
                z = int(np.clip(z + rng.integers(-1, 2), 2, 13)); u = int(np.clip(u + (1 if k % 2 else 0), 2, 21))
                x, y = [(21, u), (2, u), (u, 21), (u, 2)][face]
                v.m[z, y, x] = G
    if state == 'crack66':
        crack(5, 6)
    if state == 'crack33':
        crack(10, 8)
        for _ in range(6):                                        # dents: chunks knocked off
            x, y, z = int(rng.integers(2, 22)), int(rng.choice([2, 21])), int(rng.integers(8, 15))
            v.box(x, x + 1, y, y, z, z + 1, 0)
        v.box(3, 6, 3, 6, 14, 15, 0)
    if state == 'open':
        v.box(4, 19, 4, 19, 3, 15, 0)                             # hollow interior
        v.box(4, 19, 4, 19, 2, 2, G)
        v.box(2, 21, 2, 21, 14, 15, 0)                            # cap blown off
        v.box(14, 21, 2, 21, 10, 13, 0)                           # front wall peeled
        v.box(22, 23, 2, 21, 2, 3, P); v.paint(22, 23, 6, 8, 2, 3, S)   # front panel lying on the ground
        v.box(9, 14, 9, 14, 2, 3, M)                              # empty cradle
        v.box(11, 12, 11, 12, 3, 3, A)
    return dict(sl=bake(v, mats(CRATE_PAL, v), 1), mat=v.m.copy())


# ------------------------------------------------------------------ drop module (generic data core) 16x16x12
def drop_module(r):
    R = RAR[r]
    v = Vol(16, 16, 12)
    v.box(3, 12, 2, 13, 0, 0, F); v.box(2, 13, 3, 12, 0, 0, F)
    v.box(4, 11, 3, 12, 1, 7, P); v.box(3, 12, 4, 11, 1, 7, P)
    v.box(3, 3, 6, 9, 2, 6, E); v.box(12, 12, 6, 9, 2, 6, E)
    v.box(6, 9, 3, 3, 2, 6, E); v.box(6, 9, 12, 12, 2, 6, E)
    v.box(4, 11, 4, 11, 8, 8, F); v.box(5, 10, 5, 10, 8, 9, S)
    v.box(6, 9, 6, 9, 9, 10, E); v.box(7, 8, 7, 8, 11, 11, E)
    v.box(12, 12, 7, 8, 1, 1, A)
    pal = {P: (R['color'], None), S: ('#2A2E36', None), F: ('#15171C', None), A: (R['glow'], None), E: (R['glow'], '#FFFFFF')}
    return dict(sl=bake(v, mats(pal, v), 0), mat=v.m.copy())


# ------------------------------------------------------------------ 2-D pixel strips (rarity beam / ground ring / halo)
def rgba(h, a=255):
    return hex2rgb(h) + (a,)


def beam_strip():
    W, H, NF = 12, 104, 8
    img = Image.new('RGBA', (W * NF, H * 4), (0, 0, 0, 0))
    px = img.load()
    rng = np.random.default_rng(7)
    parts_ = [(rng.integers(1, W - 1), rng.integers(0, 104), rng.integers(2, 5)) for _ in range(10)]
    for ri, r in enumerate(RARITIES):
        R = RAR[r]; hgt = R['beamHeight']; c, g = rgba(R['color']), rgba(R['glow'])
        for f in range(NF):
            ox, oy = f * W, ri * H
            base = oy + H - 1
            for y in range(hgt):
                yy = base - y
                fade = y > hgt - 10
                for x in (5, 6):                                   # 2px core
                    if not fade or (x + y + f) % 2 == 0:
                        px[ox + x, yy] = g if (y + f * 3) % 12 < 2 else c
                for x in (3, 4, 7, 8):                             # dithered soft edges (~alpha 0.3)
                    if (x + y + f) % 3 == 0 and not fade:
                        px[ox + x, yy] = c
            if r == 'legendary' or hgt:
                for (x0, y0, spd) in parts_[: (10 if r == 'legendary' else 4)]:
                    yy = base - int((y0 + f * spd * 2) % max(hgt, 24))
                    if oy <= yy < oy + H:
                        px[ox + int(x0), yy] = g
            else:                                                  # common: tiny sparkle only, no pillar
                for k in range(3):
                    yy = base - ((f * 3 + k * 5) % 14)
                    px[ox + 3 + k * 3, yy] = c
    return img


def ring_strip(kind='ground'):
    S_ = 44 if kind == 'ground' else 28
    NF = 8
    img = Image.new('RGBA', (S_ * NF, S_ * 4), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for ri, r in enumerate(RARITIES):
        R = RAR[r]; c, g = rgba(R['color']), rgba(R['glow'])
        for f in range(NF):
            cx, cy = f * S_ + S_ // 2, ri * S_ + S_ // 2
            if kind == 'ground':
                rad = R['groundRingRadius'] + (1 if f in (3, 4, 5) else 0)      # 1.2 Hz breathing
                d.ellipse([cx - rad, cy - rad, cx + rad - 1, cy + rad - 1], outline=c, width=2)
                if f in (2, 3, 4, 5, 6):
                    rr = rad - 3
                    for a in range(0, 360, 8):
                        x = cx + rr * math.cos(math.radians(a + f * 4)); y = cy + rr * math.sin(math.radians(a + f * 4))
                        img.putpixel((int(x), int(y)), g)
            else:                                                     # hover-base halo: rotating dashes
                rad = 10
                for a in range(0, 360, 6):
                    seg = ((a + f * 15) // 30) % 2 == 0
                    x = cx + rad * math.cos(math.radians(a)); y = cy + rad * math.sin(math.radians(a))
                    img.putpixel((int(round(x)), int(round(y))), g if seg else c)
                d.ellipse([cx - 4, cy - 4, cx + 3, cy + 3], outline=c, width=1)
    return img


# ------------------------------------------------------------------ HUD icons
WHITE = (255, 255, 255, 255)
OUTL = (16, 19, 26, 255)


def silhouette(mask, size=24, inner=22):
    ys, xs = np.nonzero(mask)
    m = mask[ys.min():ys.max() + 1, xs.min():xs.max() + 1].astype(float)
    h, w = m.shape
    k = inner / max(h, w)
    nh, nw = max(1, int(round(h * k))), max(1, int(round(w * k)))
    im = Image.fromarray((m * 255).astype(np.uint8)).resize((nw, nh), Image.BOX)
    a = np.array(im) > 90
    out = np.zeros((size, size), bool)
    oy, ox = (size - nh) // 2, (size - nw) // 2
    out[oy:oy + nh, ox:ox + nw] = a
    return out


def icon_img(mask, outline=True):
    size = mask.shape[0]
    img = np.zeros((size, size, 4), np.uint8)
    if outline:
        p = np.pad(mask, 1)
        ring = (p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]) & ~mask
        img[ring] = OUTL
    img[mask] = WHITE
    return Image.fromarray(img, 'RGBA')


def part_mask(parts, pid, view, frame=0):
    m = parts[pid]['frames'][min(frame, len(parts[pid]['frames']) - 1)]['mat'] > 0     # (Z,H,W)
    if view == 'top':
        return m.any(0)                    # (y, x)  -> x right = forward
    if view == 'side':
        return m.any(1)[::-1]              # (z, x)
    if view == 'front':
        return m.any(2)[::-1]              # (z, y)


def hud_icons(parts):
    icons = {}
    icons['slot_legs'] = silhouette(part_mask(parts, 'legs_vanguard_biped', 'side'))
    icons['slot_torso'] = silhouette(part_mask(parts, 'torso_vanguard_core', 'front'))
    icons['slot_head'] = silhouette(part_mask(parts, 'head_vanguard_scanner', 'front'))
    icons['slot_backpack'] = silhouette(part_mask(parts, 'pack_vanguard_vector', 'top').T[::-1])
    arm = silhouette(part_mask(parts, 'arm_pulse_rifle', 'side'))
    icons['slot_rightArm'] = arm
    icons['slot_leftArm'] = arm[:, ::-1]
    for pid in [p for p in parts if parts[p]['slot'] == 'arm']:
        fr = 1 if pid in ('arm_hf_blade',) else 0
        icons['weapon_' + pid[4:]] = silhouette(part_mask(parts, pid, 'top', fr))
    out = {k: icon_img(v) for k, v in icons.items()}
    # --- hand-drawn small glyphs
    def canvas(s):
        im = Image.new('RGBA', (s, s), (0, 0, 0, 0)); return im, ImageDraw.Draw(im)
    im, d = canvas(18)                                              # edge arrow (points +X; rotate at runtime)
    d.polygon([(2, 2), (16, 9), (2, 16), (6, 9)], fill=WHITE, outline=OUTL); out['edge_arrow_18'] = im
    im, d = canvas(16)                                              # overheat
    d.polygon([(8, 1), (13, 8), (12, 13), (8, 15), (4, 13), (3, 8)], fill=WHITE, outline=OUTL)
    d.rectangle([7, 5, 8, 10], fill=OUTL); d.rectangle([7, 12, 8, 13], fill=OUTL); out['overheat_16'] = im
    im, d = canvas(16)                                              # lock-on reticle
    d.ellipse([2, 2, 13, 13], outline=WHITE, width=2)
    for (a, b) in (((7, 0), (8, 4)), ((7, 11), (8, 15)), ((0, 7), (4, 8)), ((11, 7), (15, 8))):
        d.rectangle([a, b], fill=WHITE)
    out['lock_16'] = im
    def wrench(d, s, ox=0, oy=0):
        k = s / 24
        d.line([(ox + 6 * k, oy + 18 * k), (ox + 15 * k, oy + 9 * k)], fill=WHITE, width=max(2, int(4 * k)))
        d.ellipse([ox + 13 * k, oy + 3 * k, ox + 21 * k, oy + 11 * k], fill=WHITE)
        d.rectangle([ox + 17 * k, oy + 3 * k, ox + 21 * k, oy + 6 * k], fill=(0, 0, 0, 0))
        d.ellipse([ox + 3 * k, oy + 15 * k, ox + 8 * k, oy + 20 * k], fill=WHITE)
    im, d = canvas(24); wrench(d, 24)
    d.polygon([(2, 3), (9, 3), (9, 0), (13, 5), (9, 10), (9, 7), (2, 7)], fill=WHITE)   # swap arrow
    out['swap_24'] = add_outline_rgba(im)
    im, d = canvas(12); wrench(d, 12); out['detached_12'] = add_outline_rgba(im)
    # key badges (3x5 pixel font)
    FONT = {'L': ['100', '100', '100', '100', '111'], 'M': ['101', '111', '111', '101', '101'], 'B': ['110', '101', '110', '101', '110'],
            'R': ['110', '101', '110', '101', '101'], 'E': ['111', '100', '110', '100', '111']}
    for key, txt in (('LMB', 'LMB'), ('RMB', 'RMB'), ('E', 'E'), ('SHIFT', None)):
        w = 4 * len(txt) + 3 if txt else 11
        a = np.zeros((9, w, 4), np.uint8)
        a[:, :] = OUTL; a[0, :] = a[-1, :] = WHITE; a[:, 0] = a[:, -1] = WHITE
        if txt:
            for ci, ch in enumerate(txt):
                for ry, row in enumerate(FONT[ch]):
                    for rx, bit in enumerate(row):
                        if bit == '1': a[2 + ry, 2 + ci * 4 + rx] = WHITE
        else:
            for (yy, x0, x1) in ((2, 5, 5), (3, 4, 6), (4, 3, 7), (5, 4, 6), (6, 4, 6)):
                a[yy, x0:x1 + 1] = WHITE
        out['key_' + key] = Image.fromarray(a, 'RGBA')
    return out


def add_outline_rgba(im):
    a = np.array(im); al = a[..., 3] > 127
    a[..., 3] = np.where(al, 255, 0)
    p = np.pad(al, 1); ring = (p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]) & ~al
    a[ring] = OUTL; a[al] = WHITE
    return Image.fromarray(a, 'RGBA')


def cd_sweep(size=36, nf=12):
    """CD mask: white clockwise sector (remaining cooldown) from 12 o'clock; frame i = (nf-i)/nf remaining."""
    img = Image.new('RGBA', (size * nf, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for i in range(nf):
        rem = (nf - i) / nf
        d.pieslice([i * size - size, -size // 2, i * size + 2 * size - 1, size + size // 2 - 1], -90, -90 + 360 * rem, fill=WHITE)
        d.rectangle([i * size - size, -size // 2, i * size - 1, size], fill=(0, 0, 0, 0))
    # crop each frame to its own cell (pieslice was drawn oversized to cover the square)
    out = Image.new('RGBA', (size * nf, size), (0, 0, 0, 0))
    for i in range(nf):
        rem = (nf - i) / nf
        cell = Image.new('RGBA', (size * 3, size * 3), (0, 0, 0, 0)); dc = ImageDraw.Draw(cell)
        dc.pieslice([0, 0, size * 3 - 1, size * 3 - 1], -90, -90 + 360 * rem, fill=WHITE)
        out.paste(cell.crop((size, size, 2 * size, 2 * size)), (i * size, 0))
    return out
