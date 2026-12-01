"""Mecha Roguelike v0.1 — enemies, obstacles, VFX strips, vfx palette, preview.

Run:  python3 assets/scripts/v01_world_assets.py      (after / independent of mecha_concepts.py)
Outputs (relative to assets/):
  enemies/ripper/{slices.png, slices_telegraph.png, spec.json}
  enemies/bastion/{base_slices.png, turret_slices.png, turret_slices_telegraph.png, spec.json}
  obstacles/cover_low/{slices.png, slices_v.png, spec.json}
  obstacles/pillar_tall/{slices.png, spec.json}
  vfx/{vfx_palette.json, jetpack_flame_strip.png, landing_ring_strip.png, muzzle_flash_strip.png}
  manifest.v01_art_patch.json        (suggested manifest entries — NOT applied to manifest.json)
  previews/v01_enemies_obstacles_preview.png
Conventions = mecha concepts: facing +X, horizontal strip, layer 0 leftmost, alpha 0/255 only.
Deterministic (hash noise, no RNG state).
"""
from __future__ import annotations
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(__file__))
from voxlib import (Vol, make_tones, bake, strip, render, upscale, font, grid_bg, paste_center,
                    hex2rgb, rgb2hex, lerp)
import mecha_concepts as MC

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OBL = dict(squash=0.6, step=1.0)
ENGINE_PX_PER_UNIT = 2      # art px per engine world unit (mecha skins use scale 0.5)

# shared material ids
P, S, F, A, A2, M, E, T, G, N, C1, C2, R = range(1, 14)
NAMES = {P: 'primary', S: 'secondary', F: 'frame', A: 'accent', A2: 'accent2', M: 'metal', E: 'sensor_glow',
         T: 'thrust_glow', G: 'glass', N: 'neon', C1: 'concrete', C2: 'concrete_var', R: 'reflector'}
EMISSIVE = {E, T, N}

ACID, DANGER = '#9BFF3A', '#FF3B3B'


def hnoise(x, y, z, seed=0):
    h = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return (h & 0xFFFF) / 65535.0


def mats_from(pal):
    out = {}
    for mid, (base, hi) in pal.items():
        out[mid] = {'name': NAMES[mid], 'emissive': mid in EMISSIVE,
                    'tones': make_tones(base, emissive=mid in EMISSIVE, hi=hi)}
    return out


def used(mats, *vols):
    ids = set()
    for v in vols:
        ids |= set(np.unique(v.m).tolist())
    return {k: v for k, v in mats.items() if k in ids}


def pal_json(mats):
    return {m['name']: {'emissive': m['emissive'], **m['tones']} for m in mats.values()}


def save_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w') as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)


# ===================================================================== RIPPER
def ripper():
    W = H = 24
    v = Vol(W, H, 16)
    # legs (4, digitigrade-ish, splayed)
    for (x0, y0) in ((15, 2), (5, 3)):
        v.box(x0, x0 + 2, y0, y0 + 2, 0, 0, F, mirror=True)           # foot
        v.box(x0, x0 + 2, y0 + 1, y0 + 3, 1, 3, S, mirror=True)       # shin
        v.box(x0 - 1, x0 + 2, y0 + 2, y0 + 5, 4, 6, P, mirror=True)   # thigh plate
    # hull: low wedge, nose forward
    v.box(5, 16, 7, 16, 4, 8, P)
    v.box(4, 6, 8, 15, 5, 9, S)                                         # rear plate
    v.box(16, 19, 8, 15, 4, 7, P)                                        # head
    v.box(19, 21, 9, 14, 4, 6, S)                                        # snout
    v.box(20, 22, 9, 14, 3, 3, A)                                        # lower fangs
    v.box(21, 21, 10, 13, 2, 2, A)
    v.box(7, 15, 8, 15, 9, 10, P)                                        # back armour
    v.box(8, 14, 11, 12, 10, 10, S)                                      # spine seam
    for x, hgt in ((7, 12), (10, 13), (13, 13)):                         # dorsal bone spikes
        v.box(x, x, 11, 12, 11, hgt, A)
        v.box(x - 1, x, 11, 12, 11, 11, A)
    v.box(17, 19, 10, 13, 8, 8, F)                                       # sensor socket
    v.box(18, 19, 10, 13, 8, 9, E)                                       # acid sensor core (front-top)
    v.box(20, 20, 10, 13, 5, 6, E)                                       # snout eye slit
    # forward scythe claws (bone)
    v.box(14, 17, 5, 7, 6, 8, F, mirror=True)                            # shoulder
    v.box(17, 21, 4, 5, 7, 8, A, mirror=True)                            # blade
    v.box(21, 23, 4, 6, 6, 7, A, mirror=True)                            # hooked tip, curls inward
    v.box(23, 23, 6, 7, 5, 6, A, mirror=True)
    v.box(18, 20, 5, 5, 6, 6, S, mirror=True)                            # blade root
    pal = {P: ('#B8402F', '#D8664A'), S: ('#4A2A22', None), F: ('#24161A', None), A: ('#D8CFC0', '#F4EEE2'),
           E: (ACID, '#E6FFC2')}
    pal_t = dict(pal); pal_t[E] = (DANGER, '#FFC2B8')
    mats = used(mats_from(pal), v); mats_t = used(mats_from(pal_t), v)
    sl, sl_t = bake(v, mats, 1), bake(v, mats_t, 1)
    pts = {'bite': {'x': 24, 'y': 12, 'z': 5, 'note': 'contact / lunge point (front of claws)'},
           'claw_L': {'x': 24, 'y': 6.5, 'z': 5.5}, 'claw_R': {'x': 24, 'y': 17.5, 'z': 5.5},
           'sensor': {'x': 19, 'y': 12, 'z': 9.5}}
    return dict(v=v, sl=sl, sl_t=sl_t, mats=mats, mats_t=mats_t, pts=pts, W=W, H=H, outline=(58, 10, 14))


# ===================================================================== BASTION
def bastion():
    W = H = 32
    b = Vol(W, H, 10)
    # twin tracks
    b.box(3, 28, 3, 9, 0, 4, F, mirror=True)
    for x in range(3, 29, 3):                                            # tread lugs
        b.paint(x, x, 3, 9, 0, 0, S, mirror=True)
        b.paint(x, x, 3, 3, 0, 4, S, mirror=True)
    b.box(2, 3, 4, 8, 1, 3, M, mirror=True); b.box(28, 29, 4, 8, 1, 3, M, mirror=True)   # sprockets
    b.box(4, 27, 2, 9, 5, 5, P, mirror=True)                             # track skirts
    b.paint(4, 27, 2, 2, 5, 5, A, mirror=True)                           # rust skirt edge
    # hull
    b.box(6, 25, 9, 22, 2, 7, P)
    b.box(25, 28, 10, 21, 2, 5, S)                                       # front glacis
    b.paint(28, 28, 10, 21, 2, 5, A)                                     # rust bumper
    b.box(4, 6, 11, 20, 3, 7, S)                                         # rear engine
    b.box(4, 4, 12, 14, 4, 5, F); b.box(4, 4, 17, 19, 4, 5, F)           # exhausts
    b.box(7, 24, 10, 21, 8, 8, S)
    b.cyl(16, 16, 7, 9, 9, F); b.cyl(16, 16, 4, 9, 9, M)                 # turret ring
    # turret (18 layers, drawn from z = 10)
    t = Vol(W, H, 18)
    t.cyl(16, 16, 6, 0, 1, F)
    t.box(9, 22, 9, 22, 1, 7, P)                                         # turret body
    t.box(22, 25, 10, 21, 2, 6, S)                                       # mantlet
    for yb in (10, 20):                                                  # twin barrels (+X)
        t.box(25, 29, yb, yb + 1, 3, 4, M)
        t.box(29, 31, yb - 1, yb + 2, 2, 5, F)                           # muzzle brakes
        t.box(31, 31, yb, yb + 1, 3, 4, E)                               # muzzle glow
    t.box(5, 9, 11, 20, 2, 7, A)                                         # rust ammo box (rear)
    t.box(5, 9, 15, 16, 7, 7, F)
    t.box(7, 24, 7, 24, 8, 9, S)                                         # shield top cap
    t.box(8, 23, 8, 23, 10, 10, P)
    t.paint(7, 24, 7, 7, 8, 9, A, mirror=True)                           # rust edge
    t.paint(24, 24, 7, 24, 8, 9, A)
    t.box(14, 19, 14, 18, 11, 13, F)                                     # scope housing
    t.box(19, 20, 15, 17, 12, 13, E)                                     # acid scope lens (+X)
    t.box(15, 17, 15, 17, 14, 14, E)                                     # scope top glow
    t.box(10, 10, 21, 21, 11, 16, M); t.box(10, 10, 21, 21, 17, 17, E)   # antenna
    pal = {P: ('#5F6B3A', '#7C8A4C'), S: ('#2E3320', None), F: ('#1C1F16', None), A: ('#B0662E', '#D08443'),
           M: ('#7F8576', None), E: (ACID, '#E6FFC2')}
    pal_t = dict(pal); pal_t[E] = (DANGER, '#FFC2B8')
    mats = used(mats_from(pal), b, t); mats_t = used(mats_from(pal_t), b, t)
    pts = {'muzzle_L': {'part': 'turret', 'x': 32, 'y': 11, 'z': 3.5},
           'muzzle_R': {'part': 'turret', 'x': 32, 'y': 21, 'z': 3.5},
           'scope': {'part': 'turret', 'x': 21, 'y': 16, 'z': 12.5},
           'exhaust': [{'part': 'base', 'x': 4, 'y': 13, 'z': 4.5}, {'part': 'base', 'x': 4, 'y': 18, 'z': 4.5}]}
    return dict(b=b, t=t, sl_b=bake(b, mats, 1), sl_t=bake(t, mats, 0), sl_tt=bake(t, mats_t, 0),
                mats=mats, pts=pts, W=W, H=H, outline=(28, 32, 14))


# ===================================================================== COVER LOW
def cover_low(W=160, H=24, Z=24):
    v = Vol(W, H, Z)
    v.box(0, W - 1, 0, H - 1, 0, 1, F)                                   # dark footing
    for z in range(2, Z):
        k = 1 if z < Z - 3 else 1 + (z - (Z - 4))                        # chamfered top edge
        v.box(k, W - 1 - k, k, H - 1 - k, z, z, C1)
    # concrete texture (hash scatter) on everything that is concrete
    m = v.m
    for z in range(Z):
        for y in range(H):
            for x in range(W):
                if m[z, y, x] == C1 and hnoise(x // 2, y // 2, z // 2, 3) < 0.22:
                    m[z, y, x] = C2
    # panel joints every 32 px, recessed seams
    for x in range(32, W, 32):
        v.paint(x, x, 0, H - 1, 2, Z - 1, F)
    # low-saturation teal reflector band on long faces
    v.paint(2, W - 3, 1, 1, Z - 12, Z - 10, R); v.paint(2, W - 3, H - 2, H - 2, Z - 12, Z - 10, R)
    for x in range(32, W, 32):
        v.paint(x, x, 0, H - 1, Z - 12, Z - 10, F)
    # warning edges: muted amber/black chevrons on both short ends + corner caps
    for x0, x1 in ((0, 3), (W - 4, W - 1)):
        for z in range(2, Z):
            for y in range(H):
                for x in range(x0, x1 + 1):
                    if m[z, y, x]:
                        m[z, y, x] = A if ((y + z) // 3) % 2 else F
    # lifting lugs on top
    for x in range(16, W, 32):
        v.box(x - 1, x + 1, H // 2 - 1, H // 2, Z, Z, M) if Z < v.Z else None
        v.paint(x - 1, x + 1, H // 2 - 2, H // 2 + 1, Z - 1, Z - 1, M)
    pal = {F: ('#2B303B', None), C1: ('#6B7280', '#8A92A0'), C2: ('#5E6573', None), R: ('#4FB3BF', '#7FCAD2'),
           A: ('#A68A3E', None), M: ('#4A505C', None)}
    mats = used(mats_from(pal), v)
    return dict(v=v, sl=bake(v, mats, 1), mats=mats, W=W, H=H, Z=Z, outline=(16, 19, 26))


# ===================================================================== PILLAR TALL
def pillar_tall(W=64, Z=128):
    H = W
    v = Vol(W, H, Z)
    v.box(0, W - 1, 0, H - 1, 0, 1, F)                                   # foot
    v.box(1, W - 2, 1, H - 2, 2, 9, C1)                                  # concrete plinth
    v.paint(1, W - 2, 1, H - 2, 9, 9, F)
    lo, hi = 7, W - 8                                                    # column body 38 px
    for z in range(10, Z - 8):
        v.box(lo, hi, lo + 2, hi - 2, z, z, P)
        v.box(lo + 2, hi - 2, lo, hi, z, z, P)
        v.box(lo + 1, hi - 1, lo + 1, hi - 1, z, z, P)                   # chamfered corners
    # vertical ribs, 3 per face, 2 px proud
    c = W // 2
    for off in (-W // 5, 0, W // 5):
        v.box(c + off - 1, c + off, lo - 2, lo - 1, 10, Z - 9, S, mirror=True)       # N/S faces
        v.box(lo - 2, lo - 1, c + off - 1, c + off, 10, Z - 9, S)                    # W face
        v.box(hi + 1, hi + 2, c + off - 1, c + off, 10, Z - 9, S)                    # E face
    # horizontal bands every 16 layers with bolts
    for z in range(24, Z - 8, 16):
        v.paint(0, W - 1, 0, H - 1, z, z + 1, F)
        for off in (-W // 10, W // 10):
            v.paint(c + off, c + off, 0, H - 1, z, z, M)
            v.paint(0, W - 1, c + off, c + off, z, z, M)
    # top cap
    v.box(4, W - 5, 4, H - 5, Z - 8, Z - 4, S)
    v.box(5, W - 6, 5, H - 6, Z - 3, Z - 3, P)
    v.paint(4, W - 5, 4, H - 5, Z - 8, Z - 8, F)
    v.box(c - 5, c + 4, c - 5, c + 4, Z - 2, Z - 2, F)                   # lamp housing
    v.box(c - 3, c + 2, c - 3, c + 2, Z - 2, Z - 1, E)                   # cold-white lamp
    v.box(c - 4, c + 3, c - 4, c + 3, Z - 1, Z - 1, F)
    v.box(c - 3, c + 2, c - 3, c + 2, Z - 1, Z - 1, E)
    pal = {P: ('#3B4250', '#4E5666'), S: ('#252A35', '#353B48'), F: ('#161A22', None), M: ('#59606E', '#7A8290'),
           C1: ('#4A505C', None), E: ('#DDEBFF', '#FFFFFF')}
    mats = used(mats_from(pal), v)
    return dict(v=v, sl=bake(v, mats, 1), mats=mats, W=W, H=H, Z=Z, outline=(10, 12, 18))


# ===================================================================== VFX
CONCEPT_FX = {
    'A': dict(muzzle=['#FFF4CF', '#FFA733', '#FF5A1F'], beam=['#FFD27A', '#FF8A1F'], flame=['#FFF4CF', '#FFA733', '#FF5A1F'],
              landing_ring=['#FFE2A8', '#FFA733', '#8A5A2A'], ground_ring='#3EF2FF', outline='#120F0A'),
    'B': dict(muzzle=['#EAFBFF', '#5FD4FF', '#2B7BFF'], beam=['#D8FFFF', '#3EF2FF'], flame=['#EAFBFF', '#5FD4FF', '#2B7BFF'],
              landing_ring=['#EAFBFF', '#5FD4FF', '#2A5BD0'], ground_ring='#3EF2FF', outline='#141A2A'),
    'C': dict(muzzle=['#FFB3F1', '#FF2BD6', '#7A1CFF'], beam=['#FFA6F0', '#FF2BD6'], flame=['#F7DDFF', '#C04BFF', '#7A1CFF'],
              landing_ring=['#FFB3F1', '#C04BFF', '#3A1240'], ground_ring='#3EF2FF', outline='#3A1240'),
}
ENEMY_FX = dict(muzzle=['#FFFFFF', ACID, '#4F8F1A'], telegraph=DANGER)


def flame_frame(cols, f, w=16, h=32):
    """Pixel flame pointing DOWN (+y), nozzle at top centre. Frame f in 0..3."""
    img = np.zeros((h, w, 4), np.uint8)
    L = [26, 30, 24, 28][f]
    wob = [0, 1, 0, -1][f]
    for y in range(h):
        t = y / L
        if t > 1:
            continue
        r = (w / 2 - 1.5) * (1 - t) ** 0.7 * (1 + 0.15 * math.sin(y * 0.9 + f * 1.7)) + 0.5
        cx = w / 2 + wob * t * 1.5
        for x in range(w):
            d = abs(x + 0.5 - cx)
            if d <= r:
                rr = d / max(r, 0.01)
                if t < 0.55 and rr < 0.45:
                    c = cols[0]
                elif t < 0.85 and rr < 0.85:
                    c = cols[1]
                else:
                    c = cols[2]
                img[y, x] = hex2rgb(c) + (255,)
    # sparks
    for i in range(3):
        sy = int((L * 0.6 + (f * 5 + i * 7) % 10)) % h
        sx = int(w / 2 + ((f * 3 + i * 5) % 9) - 4)
        if 0 <= sy < h and 0 <= sx < w:
            img[sy, sx] = hex2rgb(cols[0]) + (255,)
    return img


def ring_frame(cols, f, size=64, squash=1.0):
    """Expanding shock ring (top-down circle), frame f in 0..4; pixel-dithered fade, alpha 0/255 only."""
    img = np.zeros((size, size, 4), np.uint8)
    R = [6, 12, 18, 24, 29][f]
    th = [3, 3, 2, 2, 1][f]
    dither = [1.0, 1.0, 0.75, 0.5, 0.3][f]
    c = size / 2
    for y in range(size):
        for x in range(size):
            d = math.hypot(x + 0.5 - c, (y + 0.5 - c) / squash)
            if R - th <= d <= R:
                if hnoise(x, y, f, 9) > dither:
                    continue
                inner = (d - (R - th)) / max(th, 1)
                col = cols[0] if inner > 0.66 and f < 3 else (cols[1] if f < 4 else cols[2])
                img[y, x] = hex2rgb(col) + (255,)
            elif f == 0 and d < R - th:
                img[y, x] = hex2rgb(cols[0]) + (255,) if d < 3 else img[y, x]
    return img


def muzzle_frame(cols, f, w=16, h=16):
    """Muzzle flash pointing +X (origin at left-centre). frame 0 big star, 1 cone, 2 small puff."""
    img = np.zeros((h, w, 4), np.uint8)
    cy = h / 2
    L = [14, 11, 6][f]
    for y in range(h):
        for x in range(w):
            dx, dy = x + 0.5, abs(y + 0.5 - cy)
            if f < 2:
                hw = (1 - dx / L) * (5.5 if f == 0 else 4) if dx < L else -1
                side = (f == 0 and dx < 6 and abs(dy - (6 - dx)) < 0.8)       # side spikes
                if dy <= hw or side:
                    rr = dy / max(hw, 0.1) if hw > 0 else 1
                    col = cols[0] if (dx < L * 0.45 and rr < 0.5) else (cols[1] if dx < L * 0.8 else cols[2])
                    img[y, x] = hex2rgb(col) + (255,)
            else:
                d = math.hypot(dx - 4, dy)
                if d < 3.2:
                    img[y, x] = hex2rgb(cols[1] if d < 1.8 else cols[2]) + (255,)
    return img


def vfx_strips():
    d = os.path.join(ROOT, 'vfx'); os.makedirs(d, exist_ok=True)
    rows = [('A', CONCEPT_FX['A']), ('B', CONCEPT_FX['B']), ('C', CONCEPT_FX['C'])]
    fl = np.concatenate([np.concatenate([flame_frame(r['flame'], f) for f in range(4)], 1) for _, r in rows], 0)
    Image.fromarray(fl, 'RGBA').save(os.path.join(d, 'jetpack_flame_strip.png'))
    rg = np.concatenate([np.concatenate([ring_frame(r['landing_ring'], f) for f in range(5)], 1) for _, r in rows], 0)
    Image.fromarray(rg, 'RGBA').save(os.path.join(d, 'landing_ring_strip.png'))
    mrows = [r['muzzle'] for _, r in rows] + [ENEMY_FX['muzzle']]
    mz = np.concatenate([np.concatenate([muzzle_frame(c, f) for f in range(3)], 1) for c in mrows], 0)
    Image.fromarray(mz, 'RGBA').save(os.path.join(d, 'muzzle_flash_strip.png'))
    return fl, rg, mz


def vfx_palette(rip, bas):
    def tones(mats, name):
        for m in mats.values():
            if m['name'] == name:
                return m['tones']['base']
    pal = {
        'version': 1,
        'doc': 'Mecha Roguelike v0.1 VFX colours. Hex sRGB. Player concepts A/B/C, enemies, hit feedback. '
               'Strips in this folder: rows follow the order given in strips.*.rows.',
        'player': {},
        'enemy': {
            'ground_ring': {'color': DANGER, 'alpha': 0.35},
            'telegraph': {'color': DANGER, 'blink_hz': 12, 'ripper_windup_s': 0.25, 'bastion_windup_s': 0.5,
                          'note': 'swap sensor_glow -> red: use *_telegraph.png strips or tint emissive pixels'},
            'sensor_glow': ACID,
            'bullet': {'core': '#FFFFFF', 'main': '#FF3B7A', 'trail': '#B0123F', 'heavy_main': '#FF7A28',
                       'note': 'magenta-red, never cyan/orange/blue used by players'},
            'muzzle_flash': ENEMY_FX['muzzle'],
            'ripper': {k: tones(rip['mats'], k) for k in ('primary', 'secondary', 'accent', 'sensor_glow')},
            'bastion': {k: tones(bas['mats'], k) for k in ('primary', 'secondary', 'accent', 'metal', 'sensor_glow')},
        },
        'hit_feedback': {
            'flash_white': {'color': '#FFFFFF', 'frames': 2, 'ms': 33, 'method': "stack.flash canvas (source-in white) — already in src/assets.js"},
            'flash_red': {'color': DANGER, 'frames': 1, 'ms': 17, 'after_white': True},
            'crit_flash': {'color': '#FFE36B', 'frames': 3},
            'shield_hit': {'color': '#9FE8FF'},
            'screen_shake_px': {'light': 2, 'medium': 5, 'heavy': 10},
        },
        'explosion': {
            'fire': ['#FFF4CF', '#FFC14A', '#FF7A28', '#C2361C'],
            'smoke': ['#7A766C', '#5A5650', '#3A3833'],
            'debris_mech': ['#3A3F48', '#5B6472', '#2A2D33'],
            'debris_ripper': [tones(rip['mats'], 'primary'), tones(rip['mats'], 'secondary'), tones(rip['mats'], 'accent')],
            'debris_bastion': [tones(bas['mats'], 'primary'), tones(bas['mats'], 'secondary'), tones(bas['mats'], 'accent')],
            'shock_ring': '#FFAA50',
        },
        'environment': {'cover_low': ['#6B7280', '#5E6573', '#4FB3BF', '#A68A3E'], 'pillar_tall': ['#3B4250', '#252A35', '#59606E', '#DDEBFF'],
                        'rule': 'env saturation <= 35%, no emissive except pillar lamp'},
        'strips': {
            'jetpack_flame_strip.png': {'frame_w': 16, 'frame_h': 32, 'frames': 4, 'rows': ['A', 'B', 'C'], 'fps': 16,
                                        'anchor': [8, 0], 'note': 'flame points +Y (down); rotate to nozzle direction'},
            'landing_ring_strip.png': {'frame_w': 64, 'frame_h': 64, 'frames': 5, 'rows': ['A', 'B', 'C'], 'fps': 15,
                                       'anchor': [32, 32], 'note': 'top-down circle; draw with ctx.scale(1, cam.squash)'},
            'muzzle_flash_strip.png': {'frame_w': 16, 'frame_h': 16, 'frames': 3, 'rows': ['A', 'B', 'C', 'enemy'], 'fps': 30,
                                       'anchor': [0, 8], 'note': 'points +X; place anchor on muzzle, rotate by aim'},
        },
    }
    for k, fx in CONCEPT_FX.items():
        pal['player'][k] = {
            'muzzle_flash': fx['muzzle'], 'bullet': {'main': fx['beam'][1], 'core': fx['beam'][0]},
            'jet_flame': fx['flame'], 'landing_ring': fx['landing_ring'],
            'ground_ring': {'color': fx['ground_ring'], 'alpha': 0.35}, 'outline': fx['outline']}
    pal['player']['ids'] = {'A': 'industrial_a', 'B': 'vanguard_b', 'C': 'cyber_c'}
    save_json(os.path.join(ROOT, 'vfx', 'vfx_palette.json'), pal)
    return pal


# ===================================================================== export
def export_all(rip, bas, cov, pil):
    # ripper
    d = os.path.join(ROOT, 'enemies', 'ripper'); os.makedirs(d, exist_ok=True)
    strip(rip['sl']).save(os.path.join(d, 'slices.png'))
    strip(rip['sl_t']).save(os.path.join(d, 'slices_telegraph.png'))
    strip(rip['sl']).save(os.path.join(d, 'ripper_slices.png'))   # manifest stacks.ripper expectedSrc
    sc = 0.75
    save_json(os.path.join(d, 'spec.json'), {
        'id': 'ripper', 'role': 'melee chaser (engine slot: ENEMIES.scout)', 'name_zh': '近战突进型 · 撕裂者',
        'generator': 'assets/scripts/v01_world_assets.py',
        'slice': {'width': 24, 'height': 24, 'layers': 16, 'layout': 'horizontal strip, layer 0 leftmost',
                  'facing': '+X (deg 0)', 'pivot': [12, 12], 'alpha': '0/255 only'},
        'files': {'normal': 'slices.png', 'engine_copy': 'ripper_slices.png (manifest expectedSrc)', 'telegraph': 'slices_telegraph.png (sensor glow red #FF3B3B, swap/blink during wind-up)'},
        'points': rip['pts'], 'points_note': 'pixel-edge coords in slice space; z = layer',
        'engine': {'recommended_scale': sc, 'world_diameter': 24 * sc, 'world_height': 16 * sc,
                   'muzzles_bite': [(24 - 12) * sc, 0, 5 * sc],
                   'note': 'scale 0.75 matches ENEMIES.ripper radius 9 / height 12; planner-true scale would be 0.5.'},
        'palette': pal_json(rip['mats']), 'outline_color': rgb2hex(rip['outline']),
    })
    # bastion
    d = os.path.join(ROOT, 'enemies', 'bastion'); os.makedirs(d, exist_ok=True)
    strip(bas['sl_b']).save(os.path.join(d, 'base_slices.png'))
    strip(bas['sl_t']).save(os.path.join(d, 'turret_slices.png'))
    strip(bas['sl_tt']).save(os.path.join(d, 'turret_slices_telegraph.png'))
    save_json(os.path.join(d, 'spec.json'), {
        'id': 'bastion', 'role': 'ranged turret walker (engine slot: ENEMIES.sniper)', 'name_zh': '远程炮台型 · 堡垒',
        'generator': 'assets/scripts/v01_world_assets.py',
        'slice': {'width': 32, 'height': 32, 'layout': 'horizontal strip, layer 0 leftmost', 'facing': '+X (deg 0)',
                  'pivot': [16, 16], 'alpha': '0/255 only'},
        'base': {'file': 'base_slices.png', 'layers': 10, 'rotates_with': 'move direction'},
        'turret': {'file': 'turret_slices.png', 'telegraph_file': 'turret_slices_telegraph.png', 'layers': 18,
                   'rotates_with': 'aim / target'},
        'turretZOffset': 10, 'total_layers': 28,
        'points': bas['pts'], 'points_note': 'pixel-edge coords in slice space; turret z is relative to turretZOffset',
        'engine': {'recommended_scale': sc, 'mountZ': 10 * sc, 'world_diameter': 32 * sc, 'world_height': 28 * sc,
                   'muzzles': [[(32 - 16) * sc, (11 - 16) * sc, 3.5 * sc], [(32 - 16) * sc, (21 - 16) * sc, 3.5 * sc]],
                   'muzzle_world_height_on_ground': (10 + 3.5) * sc},
        'palette': pal_json(bas['mats']), 'outline_color': rgb2hex(bas['outline']),
    })
    # cover (main 160x24x24 + 32x24x24 module + N-S variant) — sizes match manifest.json obstacles.wall / .sandbag
    d = os.path.join(ROOT, 'obstacles', 'cover_low'); os.makedirs(d, exist_ok=True)
    mod = cover_low(W=32)
    strip(cov['sl']).save(os.path.join(d, 'slices.png'))
    strip(mod['sl']).save(os.path.join(d, 'module_32_slices.png'))
    slv = np.ascontiguousarray(np.transpose(cov['sl'], (0, 2, 1, 3)))      # X<->Y for N-S oriented pieces
    strip(slv).save(os.path.join(d, 'slices_v.png'))
    dl = os.path.join(ROOT, 'obstacles', 'low_cover'); os.makedirs(dl, exist_ok=True)   # dev expectedSrc slots
    strip(cov['sl']).save(os.path.join(dl, 'low_cover_160_slices.png'))
    strip(mod['sl']).save(os.path.join(dl, 'low_cover_32_slices.png'))
    save_json(os.path.join(d, 'spec.json'), {
        'id': 'cover_low', 'name_zh': '低矮可跃过掩体',
        'generator': 'assets/scripts/v01_world_assets.py',
        'files': {
            'slices.png': {'sliceWidth': 160, 'sliceHeight': 24, 'sliceCount': 24, 'strip_px': [160 * 24, 24],
                           'for': 'long wall segment along X (planner L-wall 160x24 h24); manifest obstacles.wall expectedSrc'},
            'module_32_slices.png': {'sliceWidth': 32, 'sliceHeight': 24, 'sliceCount': 24,
                                     'for': 'short module; manifest obstacles.sandbag expectedSrc (stretched to 64x14 / 56x14)'},
            'slices_v.png': {'sliceWidth': 24, 'sliceHeight': 160, 'sliceCount': 24, 'for': 'same wall oriented along Y (d > w), e.g. 14x56 / 16x80'},
            'copies_for_engine': ['../low_cover/low_cover_160_slices.png', '../low_cover/low_cover_32_slices.png'],
        },
        'units': 'art px = planner unit (docs/mvp_spec.md); engine unit = 2 art px (mecha skins scale 0.5)',
        'engine_fit': 'obstacleStack() stretches art to the instance w x d and maps sliceCount -> h layers. Detail is edge-based '
                      '(chamfer, end chevrons, reflector band, panel joints every 32 px) so non-uniform stretching stays clean.',
        'height': {'art_layers': 24, 'planner_units': 24, 'engine_h_current': 16,
                   'vs_player': 'planner: 24 of 48 -> hides the legs (VANGUARD-B lower = 23 layers). Engine sandbag h16 = 32 art layers '
                                '-> hides legs + hips. To get exactly "cover the legs" set OBSTACLES.sandbag.h = 12. '
                                'Jump apex (jumpVz 270, g 760) = 48 u clears it either way.'},
        'collision': {'aabb': 'instance w x d', 'standable': True, 'blocks_bullets_below_h': True},
        'palette': pal_json(cov['mats']),
    })
    d = os.path.join(ROOT, 'obstacles', 'pillar_tall'); os.makedirs(d, exist_ok=True)
    strip(pil['sl']).save(os.path.join(d, 'slices.png'))
    dp = os.path.join(ROOT, 'obstacles', 'pillar'); os.makedirs(dp, exist_ok=True)
    strip(pil['sl']).save(os.path.join(dp, 'pillar_slices.png'))
    save_json(os.path.join(d, 'spec.json'), {
        'id': 'pillar_tall', 'name_zh': '高大阻挡柱体', 'generator': 'assets/scripts/v01_world_assets.py',
        'files': {'slices.png': {'sliceWidth': 64, 'sliceHeight': 64, 'sliceCount': 128, 'strip_px': [64 * 128, 64]},
                  'copies_for_engine': ['../pillar/pillar_slices.png (manifest obstacles.pillar expectedSrc)']},
        'canvas_note': '8192x64 px strip (0.52 Mpx): within every browser canvas/image limit (Chrome/Firefox 32767 px side, '
                       'iOS Safari 16.7 Mpx area). normalizeStrip() copies it into one 8192x64 canvas — fine.',
        'units': 'planner 64x64 h128 = engine 32x32 h64 (current engine instances are 26x26 / 24x24 h64; art stretches)',
        'engine_fit': 'obstacleStack() draws h = 64 layers and samples art layer floor(i/64*128) = every 2nd layer: works unchanged. '
                      'Bands/ribs are >= 2 layers thick so nothing is lost. Optional: honour def.layerHeight 0.5 for obstacles to draw all 128.',
        'height': {'layers': 128, 'planner_units': 128, 'engine_units': 64,
                   'vs_player': 'jump apex 48 u (+ thrust) vs pillar 64 u: never clears it as long as thrust apex stays < 64 u'},
        'recommended_layerStep': {'iso': 0.9, 'top': 0.42, 'chase': 1.05, 'note': 'engine VIEWS spacing values; any value works, rep fill handles gaps'},
        'collision': {'aabb_planner': [64, 64], 'aabb_engine_current': [26, 26], 'h_engine': 64, 'standable': False, 'blocks_bullets': True},
        'palette': pal_json(pil['mats']),
    })
    # manifest patch (suggestion only)
    patch = {
        '_doc': '机甲-美术 v0.1 建议条目（引擎不读取本文件）：把下列 src / muzzles 合并进 manifest.json 即可，其余字段与开发现有条目一致。',
        'stacks': {
            'ripper': {'src': 'enemies/ripper/ripper_slices.png', 'muzzles': [[9.0, 0, 3.75]], 'sliceWidth': 24, 'sliceHeight': 24, 'sliceCount': 16, 'frames': 1,
                       'layout': 'horizontal', 'order': 'bottom-up', 'layerHeight': 1, 'scale': sc, 'facingDeg': 0, 'pivot': [12, 12], 'mountZ': 0},
            'bastion_base': {'src': 'enemies/bastion/base_slices.png', 'sliceWidth': 32, 'sliceHeight': 32, 'sliceCount': 10, 'frames': 1,
                             'layout': 'horizontal', 'order': 'bottom-up', 'layerHeight': 1, 'scale': sc, 'facingDeg': 0, 'pivot': [16, 16]},
            'bastion_turret': {'src': 'enemies/bastion/turret_slices.png', 'sliceWidth': 32, 'sliceHeight': 32, 'sliceCount': 18, 'frames': 1,
                               'layout': 'horizontal', 'order': 'bottom-up', 'layerHeight': 1, 'scale': sc, 'facingDeg': 0, 'pivot': [16, 16],
                               'mountZ': 10 * sc, 'muzzles': [[12.0, -3.75, 2.625], [12.0, 3.75, 2.625]]},
        },
        'obstacles': {
            'sandbag': {'src': 'obstacles/low_cover/low_cover_32_slices.png', 'sliceWidth': 32, 'sliceHeight': 24, 'sliceCount': 24, 'layout': 'horizontal', 'order': 'bottom-up'},
            'wall': {'src': 'obstacles/low_cover/low_cover_160_slices.png', 'sliceWidth': 160, 'sliceHeight': 24, 'sliceCount': 24, 'layout': 'horizontal', 'order': 'bottom-up'},
            'pillar': {'src': 'obstacles/pillar/pillar_slices.png', 'sliceWidth': 64, 'sliceHeight': 64, 'sliceCount': 128, 'layout': 'horizontal', 'order': 'bottom-up'},
        },
        '_changes_vs_current_manifest': ['set src = expectedSrc for ripper / bastion_base / bastion_turret / sandbag / wall / pillar',
                                         'bastion_turret.muzzles -> [[12, -3.75, 2.625], [12, 3.75, 2.625]] (real barrel tips (32,11)/(32,21) z3.5)',
                                         'ripper.muzzles -> [[9, 0, 3.75]] (claw tip x 24)'],
    }
    save_json(os.path.join(ROOT, 'manifest.v01_art_patch.json'), patch)


# ===================================================================== preview
WHITE, DIM, CYAN, GOLD = (236, 240, 246, 255), (150, 160, 178, 255), (120, 220, 255, 255), (255, 214, 120, 255)


def label(d, xy, text, size=18, fill=WHITE, anchor='la', bold=True):
    d.text(xy, text, font=font(size, bold), fill=fill, anchor=anchor)


def panel(img, box, title):
    d = ImageDraw.Draw(img)
    d.rounded_rectangle(box, 10, fill=(22, 26, 36, 235), outline=(52, 62, 84, 255), width=2)
    label(d, (box[0] + 14, box[1] + 10), title, 17, CYAN)


def preview(rip, bas, cov, pil, fx):
    r = math.radians
    vb = MC.build(MC.concept_b)
    Wd, Hd = 2400, 2380
    img = grid_bg(Wd, Hd)
    d = ImageDraw.Draw(img)
    label(d, (40, 26), 'MECHA ROGUELIKE v0.1 · ENEMIES / OBSTACLES / VFX  敌机 · 障碍物 · 特效', 40)
    label(d, (40, 84), 'All stacks face +X · horizontal strips, layer 0 leftmost · oblique: squash 0.6 / layerStep 1.0 · nearest-neighbour',
          20, DIM, bold=False)

    def put(im, box, sc, cy_off=14):
        paste_center(img, upscale(im, sc), (box[0] + box[2]) // 2, (box[1] + box[3]) // 2 + cy_off)

    # ---- row 1: Ripper
    y0 = 130
    rows = [
        (f"RIPPER 近战突进型 · 24×24×16 · TOP 俯视", render([(rip['sl'], 0, 0)], k=6, squash=1, step=0, outline=rip['outline'])[0]),
        ("RIPPER · OBLIQUE 45° (heading 30°)", render([(rip['sl'], r(30), 0)], k=6, outline=rip['outline'], shadow=(11, 110), **OBL)[0]),
        ("RIPPER · OBLIQUE 45° (heading 210°)", render([(rip['sl'], r(210), 0)], k=6, outline=rip['outline'], shadow=(11, 110), **OBL)[0]),
        ("RIPPER · SIDE 侧面", render([(rip['sl'], 0, 0)], k=6, squash=0, step=1, outline=rip['outline'])[0]),
        ("RIPPER · TELEGRAPH 前摇闪红", render([(rip['sl_t'], r(30), 0)], k=6, outline=rip['outline'], shadow=(11, 110), **OBL)[0]),
    ]
    pw = (Wd - 80 - 4 * 16) // 5
    for i, (t, im) in enumerate(rows):
        box = (40 + i * (pw + 16), y0, 40 + i * (pw + 16) + pw, y0 + 330)
        panel(img, box, t); put(im, box, 1)
    # ---- row 2: Bastion
    y1 = y0 + 350
    B, T_, TT = bas['sl_b'], bas['sl_t'], bas['sl_tt']
    o = bas['outline']
    rows = [
        ("BASTION 远程炮台型 · 32×32 · 10+18 · TOP", render([(B, 0, 0), (T_, 0, 10)], k=5, squash=1, step=0, outline=o)[0]),
        ("BASTION · OBLIQUE 45° base 30° / turret 30°", render([(B, r(30), 0), (T_, r(30), 10)], k=5, outline=o, shadow=(14, 110), **OBL)[0]),
        ("TURRET ROTATION 炮塔独立旋转 base 30° / turret 120°", render([(B, r(30), 0), (T_, r(120), 10)], k=5, outline=o, shadow=(14, 110), **OBL)[0]),
        ("BASTION · SIDE 侧面", render([(B, 0, 0), (T_, 0, 10)], k=5, squash=0, step=1, outline=o)[0]),
        ("BASTION · TELEGRAPH 前摇闪红 (turret -40°)", render([(B, r(30), 0), (TT, r(-40), 10)], k=5, outline=o, shadow=(14, 110), **OBL)[0]),
    ]
    for i, (t, im) in enumerate(rows):
        box = (40 + i * (pw + 16), y1, 40 + i * (pw + 16) + pw, y1 + 380)
        panel(img, box, t); put(im, box, 1)
    # ---- row 3: scale lineup (side-on oblique, everything same density)
    y2 = y1 + 400
    box = (40, y2, Wd - 40, y2 + 880)
    panel(img, box, 'SCALE LINEUP 同比例高度关系 (side 3/4 view · all at in-game scale: 2 px per engine unit · 1 layer = 0.5 u)')
    k = 2
    ob = (16, 19, 26)
    vb_parts = lambda ang, lift, off: [(vb['lo'], r(ang), lift, off), (vb['up'], r(ang), vb['L'] + lift, off)]
    APEX = 96   # jumpVz 270, g 760 -> 48 engine units = 96 layers
    ripper_k = 3  # ripper / bastion recommended scale 0.75 (= 1.5x mecha density)
    items = []
    sq, st = 0.35, 1.0
    cs = cover_low(W=64, H=28, Z=32)  # in-game sandbag (64x14 h16 engine = 128x28x32 art px) at true density
    vo = vb['outline']
    items.append(('VANGUARD-B', 'standing 49L = 24.5u', render(vb_parts(-30, 0, (0, 0)), k=k, squash=sq, step=st, outline=vo, shadow=(19, 110))))
    items.append(('BEHIND cover_low', 'in-game sandbag h16 = 32L · 挡住腿+腰', render([(cs['sl'], 0, 0, (0, 14))] + vb_parts(-30, 0, (0, -16)), k=k, squash=sq, step=st, outline=vo, shadow=(19, 110))))
    items.append(('JUMP OVER cover', '跳跃越过 (lift 40L = 20u > 16u)', render([(cs['sl'], 0, 0)] + vb_parts(-30, 40, (0, -2)), k=k, squash=sq, step=st, outline=vo)))
    items.append(('pillar_tall', '128L = 64u · 不可越过', render([(pil['sl'], 0, 0)], k=k, squash=sq, step=st, outline=pil['outline'])))
    items.append((f'JUMP APEX {APEX}L = 48u', '跳到最高点仍低于柱顶', render([(pil['sl'], 0, 0, (16, -6))] + vb_parts(-30, APEX, (-40, 8)), k=k, squash=sq, step=st, outline=vo)))
    items.append(('RIPPER', '16L × scale 0.75 = 12u', render([(rip['sl'], r(-30), 0)], k=ripper_k, squash=sq, step=st, outline=rip['outline'], shadow=(11, 110))))
    items.append(('BASTION', '28L × scale 0.75 = 21u', render([(B, r(-30), 0), (T_, r(-30), 10)], k=ripper_k, squash=sq, step=st, outline=o, shadow=(14, 110))))
    ground_y = y2 + 770
    sc = 2
    for u in range(0, 88, 8):                          # height ruler: u engine units = 2u layers
        yy = int(ground_y - u * 2 * k * st * sc)
        if yy < y2 + 50:
            break
        d.line([(80, yy), (Wd - 60, yy)], fill=(40, 48, 66, 255) if u % 16 else (64, 76, 104, 255), width=1)
        label(d, (72, yy), f"{u}u", 13, DIM, anchor='rm', bold=False)
    widths = [max(im.width * sc, 230) for _, _, (im, _) in items]
    gap = (Wd - 140 - sum(widths)) / (len(items) - 1)
    x = 110
    for (t1, t2, (im, org)), w_ in zip(items, widths):
        imu = upscale(im, sc)
        cx = x + w_ / 2
        img.alpha_composite(imu, (int(cx - imu.width / 2), int(ground_y - org[1] * sc)))
        label(d, (cx, ground_y + 44), t1, 18, WHITE, anchor='ma')
        label(d, (cx, ground_y + 70), t2, 16, DIM, anchor='ma')
        x += w_ + gap
    d.line([(80, ground_y), (Wd - 60, ground_y)], fill=(120, 220, 255, 160), width=2)
    # ---- row 4: VFX
    y3 = y2 + 900
    box = (40, y3, Wd - 40, Hd - 30)
    panel(img, box, 'VFX STRIPS 特效帧条 (rows A / B / C [/ enemy]) · shown ×4 · alpha 0/255')
    fl, rg, mz = fx
    names = [('jetpack_flame_strip.png  16×32 ×4f', fl), ('landing_ring_strip.png  64×64 ×5f', rg), ('muzzle_flash_strip.png  16×16 ×3f', mz)]
    x = 70
    for t, arr in names:
        im = Image.fromarray(arr, 'RGBA')
        s_ = 4 if arr.shape[1] < 200 else 2
        imu = upscale(im, s_)
        label(d, (x, y3 + 44), t, 16, WHITE)
        bg = Image.new('RGBA', (imu.width + 8, imu.height + 8), (12, 14, 20, 255))
        img.alpha_composite(bg, (x - 4, y3 + 72))
        img.alpha_composite(imu, (x, y3 + 76))
        x += imu.width + 80
    return img


def main():
    rip, bas, cov, pil = ripper(), bastion(), cover_low(), pillar_tall()
    export_all(rip, bas, cov, pil)
    fx = vfx_strips()
    vfx_palette(rip, bas)
    preview(rip, bas, cov, pil, fx).save(os.path.join(ROOT, 'previews', 'v01_enemies_obstacles_preview.png'))
    print('ok')


if __name__ == '__main__':
    main()
