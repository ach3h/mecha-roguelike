"""Mecha Roguelike — 3 player-mech concepts as split sprite-stack slices.

Run:  python3 assets/scripts/mecha_concepts.py
Outputs (relative to assets/):
  mecha/concept_*/lower_slices.png  upper_slices.png  spec.json
  previews/concept_*_preview.png  concept_*_slices.png  mecha_concepts.png
Deterministic: no randomness, re-running gives identical PNGs.
"""
from __future__ import annotations
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(__file__))
from voxlib import (Vol, make_tones, bake, strip, render, upscale, font, grid_bg,
                    paste_center, hex2rgb, add_outline)

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
W = H = 48          # slice size (px) for both halves
K = 2               # preview: internal px per voxel
UP = 2              # preview: nearest-neighbour upscale
OBL = dict(squash=0.6, step=1.0)     # oblique camera: ground squash 0.6, layerStep 1 px per layer

# material ids (same meaning in every concept)
P, S, F, A, A2, M, E, T, G, N = range(1, 11)
MAT_KEYS = {P: 'primary', S: 'secondary', F: 'frame', A: 'accent', A2: 'accent2',
            M: 'metal', E: 'eye_glow', T: 'thrust_glow', G: 'glass', N: 'neon'}
EMISSIVE = {E, T, N}


def hazard(v, x0, x1, y0, y1, z0, z1, ca, cb, mirror=False, period=2):
    """Diagonal warning stripes on already-filled voxels."""
    z0, z1 = v.zr(z0, z1)
    for (a, b) in ([(y0, y1)] + ([(v.H - 1 - y1, v.H - 1 - y0)] if mirror else [])):
        for z in range(z0, z1 + 1):
            for y in range(a, b + 1):
                for x in range(x0, x1 + 1):
                    if 0 <= z < v.Z and v.m[z, y, x]:
                        v.m[z, y, x] = ca if ((x + y + z) // period) % 2 else cb


# =====================================================================  A
def concept_a(v02=False, f=0):
    """v02=True: v0.2 variant (gatling right arm with spin phase f, riot shield pushed forward when f=1,
    1-layer neck collar). v02=False reproduces the v0.1 concept bit-for-bit."""
    L, U = 16, 22
    lo, up = Vol(W, H, L, zw=[1, 1, 1, 1, 1, 2, 1, 2, 1, 2, 1, 2, 1, 1, 1, 1]), Vol(W, H, U)
    # --- lower: wide stance, heavy boots, shin thrusters
    lo.box(13, 34, 7, 17, 0, 0, F, mirror=True)          # soles
    lo.box(14, 33, 7, 17, 1, 2, S, mirror=True)          # boot shell
    lo.box(30, 35, 8, 16, 0, 3, P, mirror=True)          # toe cap (yellow)
    hazard(lo, 33, 35, 8, 16, 0, 3, A2, P, mirror=True)
    lo.box(11, 15, 9, 15, 0, 3, F, mirror=True)          # heel spur
    lo.box(19, 27, 9, 15, 3, 4, F, mirror=True)          # ankle
    lo.box(17, 29, 7, 17, 5, 10, P, mirror=True)         # shin armour
    lo.box(14, 17, 9, 15, 5, 9, F, mirror=True)          # shin thruster block
    lo.box(13, 13, 10, 14, 5, 8, T, mirror=True)         # thruster glow (rear)
    lo.box(26, 31, 8, 16, 9, 12, S, mirror=True)         # knee guard
    hazard(lo, 26, 31, 8, 16, 12, 12, A2, P, mirror=True)
    lo.box(19, 28, 10, 18, 11, 13, F, mirror=True)       # thigh frame
    lo.box(21, 26, 11, 13, 11, 13, M, mirror=True)       # piston
    lo.box(17, 31, 12, 35, 12, 14, S)                    # hip block
    lo.box(16, 30, 8, 12, 11, 14, P, mirror=True)        # hip skirt
    lo.box(30, 33, 19, 28, 10, 14, P)                    # codpiece
    lo.cyl(24, 24, 6, 15, 15, F); lo.cyl(24, 24, 3, 15, 15, M)   # waist turntable
    # --- upper: blocky torso, big pauldrons, cannon + riot shield
    up.tag = 1   # v0.2 split: 1 torso / 2 head / 3 backpack / 4 left arm / 5 right arm
    up.cyl(24, 24, 5, 0, 1, F)
    up.box(19, 30, 17, 30, 1, 4, F)                      # abdomen
    up.box(15, 32, 14, 33, 4, 12, S)                     # torso core
    up.box(25, 33, 15, 32, 5, 12, P)                     # chest armour
    up.box(33, 34, 18, 29, 6, 11, P)
    up.box(34, 35, 20, 27, 7, 9, G)                      # cockpit glass
    up.box(35, 35, 21, 26, 8, 8, E)                      # cockpit status strip
    hazard(up, 31, 33, 15, 32, 12, 12, A2, P)            # chest stripes
    up.box(26, 29, 18, 29, 12, 12, S); up.box(27, 28, 19, 28, 12, 12, F)   # chest vent
    up.tag = 3
    up.box(7, 15, 15, 32, 4, 15, S)                      # backpack
    up.box(8, 14, 16, 31, 16, 16, F)
    up.box(4, 7, 16, 21, 3, 8, F, mirror=True)           # twin big nozzles
    up.box(4, 4, 17, 20, 4, 7, T, mirror=True)
    up.box(9, 11, 17, 19, 17, 20, M, mirror=True)        # exhaust stacks
    up.box(10, 10, 18, 18, 20, 20, F, mirror=True)
    up.tag = 1
    up.box(20, 28, 12, 15, 9, 13, F, mirror=True)        # shoulder joints
    up.box(14, 34, 3, 13, 11, 16, P, mirror=True)        # pauldrons
    up.box(14, 34, 2, 2, 9, 14, P, mirror=True)
    hazard(up, 14, 34, 3, 5, 16, 16, A2, P, mirror=True)       # outer warning band only
    up.box(16, 32, 6, 12, 16, 16, P, mirror=True)
    up.box(17, 31, 7, 7, 16, 16, S, mirror=True)               # panel seam
    up.box(22, 26, 5, 11, 17, 17, F, mirror=True)        # pauldron lamp housing
    up.box(23, 25, 7, 9, 17, 17, E, mirror=True)
    up.tag = 4
    # left arm: riot shield (y small = mech's left)
    up.box(20, 28, 5, 11, 4, 10, F)
    up.box(20, 32, 4, 12, 2, 7, S)
    if v02 and f == 1:                                         # v0.2 guard pose: shield pushed to the front
        up.box(33, 36, 5, 9, 3, 6, S)
        up.box(37, 40, 4, 20, 0, 12, P)
        hazard(up, 39, 40, 4, 20, 0, 12, A2, P)
        up.box(37, 38, 4, 20, 12, 12, S)
        up.box(40, 40, 10, 13, 8, 9, G)
    else:
        up.box(32, 35, 1, 15, 0, 12, P)
        hazard(up, 34, 35, 1, 15, 0, 12, A2, P)                    # stripes on shield face only
        up.box(32, 33, 1, 15, 12, 12, S)
        up.box(35, 35, 6, 9, 8, 9, G)
    up.tag = 5
    # right arm: heavy cannon
    up.box(20, 28, 36, 42, 4, 10, F)
    up.box(17, 33, 34, 44, 2, 9, S)
    up.box(25, 31, 35, 43, 9, 10, P)
    up.cyl(21, 39, 3, 10, 11, M)                         # ammo drum
    if v02:                                              # v0.2: six-barrel rotary (keeps the ammo drum)
        up.box(33, 34, 36, 42, 3, 8, F)                  # bearing collar
        up.box(35, 42, 39, 39, 5, 6, F)                  # axle (hollow centre at the muzzle end)
        up.box(43, 44, 36, 42, 2, 9, A2)                 # black end hoop
        up.box(43, 44, 37, 41, 3, 8, 0)
        for k in range(6):
            th = math.radians(60 * k + 30 * f)
            by, bz = int(round(39 + 2.2 * math.cos(th))), int(round(5.5 + 2.1 * math.sin(th)))
            up.box(35, 46, by, by, bz, bz, M)
    else:
        up.box(33, 43, 37, 41, 4, 7, M)
        up.box(43, 46, 36, 42, 3, 8, F)
        up.box(46, 46, 38, 40, 5, 6, T)                      # muzzle glow
    if v02:
        up.tag = 1
        up.box(22, 25, 20, 27, 13, 13, F)                # v0.2 neck collar (standard head seat, z13)
    up.tag = 2
    # head
    up.box(22, 25, 20, 27, 14, 18, F)                    # neck
    up.box(24, 32, 19, 28, 16, 20, S)                    # helmet (iron)
    up.box(25, 31, 20, 27, 21, 21, P)                    # yellow crown
    up.box(32, 34, 20, 27, 17, 18, F)                    # visor brow
    up.box(34, 34, 20, 27, 17, 18, E)                    # visor (front)
    up.box(31, 33, 20, 27, 20, 20, E)                    # visor (top, readable top-down)
    up.box(26, 27, 18, 29, 21, 21, F)                    # roll bar
    up.box(27, 27, 18, 18, 22, 22, E); up.box(27, 27, 29, 29, 22, 22, E)   # beacons
    pal = {P: ('#E8B12A', None), S: ('#5C6370', None), F: ('#24262C', None), A: ('#E8B12A', None),
           A2: ('#1A1B1F', None), M: ('#8A929C', None), E: ('#FF8A1F', '#FFE2A8'),
           T: ('#FFA733', '#FFF4CF'), G: ('#2C4A5C', '#5F93AD'), N: ('#FF8A1F', None)}
    pts = {
        'muzzle_main': {'part': 'upper', 'x': 47, 'y': 39, 'z': 5.5, 'dir_deg': 0, 'note': 'heavy cannon (right arm)'},
        'muzzle_alt': {'part': 'upper', 'x': 36, 'y': 8, 'z': 6, 'dir_deg': 0, 'note': 'riot shield front / ram point (left arm)'},
        'thrusters_upper': [{'x': 3.5, 'y': 18.5, 'z': 5.5, 'dir': 'back'}, {'x': 3.5, 'y': 28.5, 'z': 5.5, 'dir': 'back'}],
        'thrusters_lower': [{'x': 12.5, 'y': 12, 'z': 6.5, 'dir': 'back_down'}, {'x': 12.5, 'y': 35, 'z': 6.5, 'dir': 'back_down'}],
        'eye': {'part': 'upper', 'x': 34.5, 'y': 23.5, 'z': 17.5},
        'cockpit': {'part': 'upper', 'x': 35, 'y': 23.5, 'z': 8},
    }
    meta = dict(id='concept_a_industrial', code='A', name_en='HEAVY INDUSTRIAL', name_zh='重装工业 · 工程机甲',
                callsign='BULWARK-A', outline='#120F0A',
                tagline_en='Wide pauldrons, hazard stripes, heavy cannon + riot shield, twin rear nozzles',
                tagline_zh='宽厚肩甲 + 黑黄警戒条纹，右臂重炮、左臂防爆盾，背包双大喷口 + 排气烟囱',
                stats=dict(hp='high', speed='low', jump='short, heavy landing'))
    return lo, up, pal, pts, meta


# =====================================================================  B
def concept_b(v02=False, f=0):
    """v02=True: left shield -> 2x2 micro-missile pod, V-wings 4px narrower (fit 24x32 pack canvas),
    V-fin tips trimmed 1px (fit 16x16 head canvas)."""
    L, U = 18, 26
    lo, up = Vol(W, H, L, zw=[1, 1, 1, 1, 2, 1, 2, 1, 2, 1, 1, 2, 1, 2, 1, 1, 1, 1]), Vol(W, H, U)
    lo.box(15, 34, 10, 16, 0, 0, F, mirror=True)
    lo.box(16, 33, 10, 16, 1, 2, P, mirror=True)
    lo.box(33, 37, 11, 15, 0, 1, S, mirror=True)         # pointed blue toe
    lo.box(36, 38, 12, 14, 0, 0, S, mirror=True)
    lo.box(13, 16, 11, 15, 0, 3, S, mirror=True)         # heel
    lo.box(21, 26, 11, 15, 3, 3, F, mirror=True)
    lo.box(19, 28, 10, 16, 4, 10, P, mirror=True)        # shin (white)
    lo.box(28, 29, 11, 15, 4, 10, S, mirror=True)        # shin front plate
    lo.box(16, 18, 11, 15, 5, 9, F, mirror=True)
    lo.box(15, 15, 12, 14, 5, 8, T, mirror=True)
    lo.box(26, 30, 11, 15, 10, 12, S, mirror=True)       # knee
    lo.box(29, 30, 12, 14, 12, 12, A, mirror=True)
    lo.box(20, 27, 12, 17, 11, 14, F, mirror=True)       # thigh
    lo.box(22, 28, 11, 16, 12, 14, P, mirror=True)
    lo.box(18, 30, 14, 33, 15, 16, F)                    # hip
    lo.box(28, 32, 15, 22, 13, 16, S, mirror=True)       # front skirts
    lo.box(29, 32, 23, 24, 13, 16, A)                    # red centre
    lo.box(18, 28, 11, 13, 13, 16, P, mirror=True)       # side skirts
    lo.box(14, 18, 16, 22, 13, 16, P, mirror=True)       # rear skirts
    lo.cyl(24, 24, 5, 17, 17, F); lo.cyl(24, 24, 2, 17, 17, M)
    # upper
    up.tag = 1
    up.cyl(24, 24, 4, 0, 1, F)
    up.box(20, 29, 18, 29, 1, 4, F)
    up.box(17, 30, 16, 31, 4, 11, P)                     # torso white
    up.box(26, 32, 16, 31, 6, 12, S)                     # chest blue
    up.box(32, 33, 17, 21, 8, 10, A2, mirror=True)       # yellow vents
    up.box(32, 33, 22, 25, 6, 8, A)                      # red hatch
    up.box(22, 30, 18, 29, 12, 13, P)                    # collar
    up.tag = 3
    up.box(10, 17, 18, 29, 4, 15, P)                     # backpack
    up.box(10, 13, 19, 28, 13, 15, S)
    up.box(7, 9, 18, 22, 4, 8, F, mirror=True)
    up.box(7, 7, 19, 21, 5, 7, T, mirror=True)
    for dz in range(3):                                  # V thruster wings
        wy = 4 * v02                                     # v0.2: tips 4px inward (pack canvas 24x32)
        up.line((14, 19, 12 + dz), (4, 4 + wy, 15 + dz), S if dz < 2 else P, thick=0, mirror=True)
        up.line((13, 19, 12 + dz), (3, 5 + wy, 15 + dz), S if dz < 2 else P, thick=0, mirror=True)
    wy = 4 * v02
    up.box(2, 3, 4 + wy, 5 + wy, 13, 15, F, mirror=True)
    up.box(2, 2, 4 + wy, 5 + wy, 13, 14, T, mirror=True)           # wing-tip nozzles
    up.tag = 1
    up.box(20, 27, 13, 15, 8, 11, F, mirror=True)        # shoulder joint
    up.box(16, 30, 6, 14, 10, 13, P, mirror=True)        # shoulder
    up.box(18, 29, 7, 13, 14, 14, S, mirror=True)
    up.box(30, 33, 8, 12, 11, 13, S, mirror=True)        # sharp front point
    up.box(34, 34, 9, 11, 12, 12, S, mirror=True)
    up.box(19, 28, 9, 10, 15, 15, A, mirror=True)        # red stripe
    up.box(14, 16, 8, 12, 10, 12, S, mirror=True)        # rear flare
    up.tag = 4
    # left arm + shield
    up.box(21, 26, 7, 12, 4, 9, F)
    up.box(20, 30, 7, 12, 2, 6, P)
    if v02:                                              # v0.2: shield-shaped 2x2 micro-missile pod
        up.box(24, 33, 1, 8, 3, 10, S)                   # blue shell rim
        up.box(24, 33, 2, 7, 2, 2, S)                    # tapered keel
        up.box(25, 33, 2, 7, 4, 10, P)                   # white shell
        up.box(25, 32, 1, 1, 6, 6, A2)                   # yellow stripe
        up.box(34, 34, 1, 8, 3, 10, F)                   # launcher face
        for yy in (2, 6):
            for zz in (4, 8):
                up.box(34, 34, yy, yy + 1, zz, zz + 1, A)  # red warheads (front)
            up.box(34, 35, yy, yy + 1, 9, 9, A)           # warhead noses readable top-down
    else:
        up.box(22, 33, 3, 6, 0, 8, S)
        up.box(33, 35, 4, 5, 1, 6, S)
        up.box(26, 30, 3, 3, 3, 5, A2)
    up.tag = 5
    # right arm + pulse rifle
    up.box(21, 26, 35, 40, 4, 9, F)
    up.box(20, 30, 35, 40, 2, 6, P)
    up.box(22, 33, 37, 40, 3, 7, M)
    up.box(33, 45, 38, 39, 5, 6, M)
    up.box(26, 31, 38, 39, 8, 8, F)
    up.box(27, 27, 38, 39, 8, 8, E)
    up.box(26, 28, 38, 39, 0, 2, F)
    up.box(46, 46, 38, 39, 5, 6, E)
    up.tag = 2
    # head
    up.box(23, 30, 20, 27, 14, 19, P)
    up.box(30, 31, 21, 26, 15, 17, F)
    up.box(31, 31, 20, 27, 16, 17, E)
    up.box(29, 30, 21, 26, 18, 18, E)
    up.box(30, 31, 23, 24, 14, 14, A)
    up.box(23, 28, 23, 24, 20, 20, S)
    up.box(30, 30, 23, 24, 19, 20, A)
    up.line((30, 23, 20), (26, 15 + v02, 23), A2, mirror=True)  # V-fin (v0.2: tip 1px in, 16x16 head canvas)
    up.line((30, 23, 21), (27, 16 + v02, 24), A2, mirror=True)
    pal = {P: ('#E8ECF2', '#FFFFFF'), S: ('#2A5BD0', '#5C8CF5'), F: ('#2A2F3C', None), A: ('#E0353C', None),
           A2: ('#F6C431', None), M: ('#3B4250', None), E: ('#3EF2FF', '#D8FFFF'),
           T: ('#5FD4FF', '#EAFBFF'), G: ('#25507A', None), N: ('#3EF2FF', None)}
    pts = {
        'muzzle_main': {'part': 'upper', 'x': 47, 'y': 38.5, 'z': 5.5, 'dir_deg': 0, 'note': 'pulse rifle (right arm)'},
        'muzzle_alt': {'part': 'upper', 'x': 36, 'y': 4.5, 'z': 3.5, 'dir_deg': 0, 'note': 'shield tip / beam-saber draw point (left arm)'},
        'thrusters_upper': [{'x': 6.5, 'y': 20, 'z': 6, 'dir': 'back'}, {'x': 6.5, 'y': 28, 'z': 6, 'dir': 'back'},
                            {'x': 1.5, 'y': 4.5, 'z': 13.5, 'dir': 'back'}, {'x': 1.5, 'y': 43.5, 'z': 13.5, 'dir': 'back'}],
        'thrusters_lower': [{'x': 14.5, 'y': 13, 'z': 6.5, 'dir': 'back_down'}, {'x': 14.5, 'y': 35, 'z': 6.5, 'dir': 'back_down'}],
        'eye': {'part': 'upper', 'x': 31.5, 'y': 23.5, 'z': 16.5},
        'cockpit': {'part': 'upper', 'x': 33.5, 'y': 23.5, 'z': 7},
    }
    meta = dict(id='concept_b_vanguard', code='B', name_en='VANGUARD ASSAULT', name_zh='敏捷突击 · 白蓝先锋',
                callsign='VANGUARD-B', outline='#141A2A',
                tagline_en='White/cobalt light frame, V-fin, cyan visor, pulse rifle, V-wing boosters',
                tagline_zh='白+钴蓝+红黄点缀，V 字天线 + 青色目镜，脉冲步枪，背后 V 形推进翼（4 喷口）',
                stats=dict(hp='mid', speed='high', jump='long glide dash'))
    return lo, up, pal, pts, meta


# =====================================================================  C
def concept_c(v02=False, f=0):
    """v02=True: dorsal fins -> two docked drones (f=0 docked, f=1 launched); light blade sheathed when f=0."""
    L, U = 18, 26
    lo, up = Vol(W, H, L, zw=[1, 1, 1, 1, 2, 1, 2, 1, 2, 1, 1, 1, 2, 1, 2, 1, 1, 1]), Vol(W, H, U)
    lo.box(20, 28, 9, 15, 0, 1, P, mirror=True)          # foot pad
    lo.box(28, 34, 9, 10, 0, 1, S, mirror=True)          # claw toes
    lo.box(28, 36, 12, 12, 0, 1, S, mirror=True)
    lo.box(28, 34, 14, 15, 0, 1, S, mirror=True)
    lo.box(35, 35, 9, 10, 0, 0, A, mirror=True)          # gold claw tips
    lo.box(37, 37, 12, 12, 0, 0, A, mirror=True)
    lo.box(35, 35, 14, 15, 0, 0, A, mirror=True)
    lo.box(14, 20, 11, 13, 0, 2, F, mirror=True)         # heel spur
    lo.box(18, 23, 10, 14, 2, 3, F, mirror=True)
    for z in range(4, 10):                               # shin sloping back (digitigrade)
        xc = int(round(21 - (z - 4) * 1.0))
        lo.box(xc - 3, xc + 3, 9, 15, z, z, P, mirror=True)
        lo.box(xc - 1, xc, 9, 9, z, z, N, mirror=True)           # thin neon vein (outer side)
        lo.box(xc + 3, xc + 3, 10, 14, z, z, S, mirror=True)
    lo.box(11, 17, 10, 14, 9, 11, S, mirror=True)        # reverse knee
    lo.box(10, 10, 10, 14, 9, 11, A, mirror=True)
    lo.box(10, 10, 11, 13, 10, 10, T, mirror=True)       # knee thruster
    for z in range(11, 16):                              # thigh sweeping forward
        xc = 15 + (z - 11) * 2
        lo.box(xc - 3, xc + 3, 11, 16, z, z, S, mirror=True)
    lo.box(18, 30, 15, 32, 15, 17, P)                    # hip
    lo.paint(18, 30, 15, 15, 15, 17, A, mirror=True)
    lo.box(30, 33, 21, 26, 13, 17, P); lo.box(33, 33, 22, 25, 14, 16, A)
    lo.cyl(24, 24, 4, 17, 17, F); lo.cyl(24, 24, 2, 17, 17, N)
    # upper
    up.tag = 1
    up.cyl(24, 24, 4, 0, 1, F)
    up.box(20, 28, 19, 28, 1, 4, F)
    up.ellip(23, 23.5, 8, 9.5, 8.5, 6.2, P)              # tapered torso
    up.box(27, 33, 17, 30, 6, 12, S)                     # chest plate
    up.paint(33, 33, 17, 30, 6, 12, A)                   # gold front rim
    up.box(33, 34, 22, 25, 8, 10, N)                     # reactor core
    up.box(34, 34, 23, 24, 9, 9, E)
    up.paint(16, 31, 23, 24, 12, 14, N)                  # neon spine
    up.tag = 3
    up.box(8, 18, 19, 28, 5, 13, S)                      # streamlined pack
    up.box(5, 8, 20, 27, 6, 11, S)
    up.box(4, 5, 22, 25, 7, 10, T)                       # single big nozzle
    up.paint(8, 18, 19, 19, 5, 13, A, mirror=True)
    if v02:                                              # v0.2: fins -> two detachable drones in a recessed dock
        up.box(9, 16, 19, 28, 11, 13, 0)
        up.box(12, 13, 20, 20, 10, 10, N); up.box(12, 13, 27, 27, 10, 10, N)   # docking lights
        if f == 0:
            for oy in (13, 21):
                for (x, y, z, mm) in drone_cells():
                    up.box(x + 6, x + 6, y + oy, y + oy, z + 11, z + 11, mm)
    else:
        for z in range(13, 21):                              # swept dorsal fins (solid plates)
            k = z - 13
            up.box(15 - k, 18 - k // 2, 20 - k // 3, 20 - k // 3, z, z, P, mirror=True)
            up.box(15 - k, 15 - k, 20 - k // 3, 20 - k // 3, z, z, A, mirror=True)
    up.tag = 1
    up.box(20, 27, 13, 16, 8, 11, F, mirror=True)        # shoulder joints
    up.box(17, 29, 7, 14, 11, 14, P, mirror=True)        # shoulder blades
    for i, z in enumerate(range(13, 17)):                # swept shoulder blade, stepped
        up.box(16 - 2 * i, 27 - 2 * i, 5 - i // 2, 9 - i // 2, z, z, P, mirror=True)
        up.box(16 - 2 * i, 27 - 2 * i, 5 - i // 2, 5 - i // 2, z, z, A, mirror=True)
    up.box(19, 27, 10, 10, 14, 14, N, mirror=True)
    up.paint(29, 29, 7, 14, 11, 14, A, mirror=True)
    up.tag = 4
    # left arm: light blade
    up.box(21, 26, 8, 12, 4, 9, F)
    up.box(20, 30, 7, 12, 2, 6, P)
    up.paint(30, 30, 7, 12, 2, 6, A)
    up.box(30, 32, 8, 11, 3, 5, S)
    if not (v02 and f == 0):                             # v0.2 frame 0 = blade sheathed
        up.box(33, 46, 9, 10, 3, 5, E)                       # cyan blade
        up.box(46, 47, 9, 10, 4, 4, E)
    up.tag = 5
    # right arm: neon blaster
    up.box(21, 26, 35, 39, 4, 9, F)
    up.box(20, 34, 34, 41, 2, 7, P)
    for x in (25, 28, 31):
        up.paint(x, x, 34, 41, 2, 7, N)
    up.paint(20, 34, 34, 34, 7, 7, A)
    up.box(34, 42, 36, 39, 3, 6, S)
    up.paint(42, 42, 36, 39, 3, 6, A)
    up.box(43, 43, 37, 38, 4, 5, N)
    up.tag = 2
    # head
    up.box(24, 31, 21, 26, 14, 18, P)
    up.box(31, 33, 22, 25, 14, 16, P)
    up.box(31, 32, 21, 26, 17, 17, N)                    # visor slit
    up.box(33, 34, 22, 25, 15, 15, N)
    up.box(32, 32, 22, 22, 17, 17, E); up.box(32, 32, 25, 25, 17, 17, E)   # cyan pupils
    up.line((27, 22, 19), (19, 20, 23), A, mirror=True)  # swept horns
    pal = {P: ('#24252B', '#3C3E48'), S: ('#3A3D47', '#575B68'), F: ('#0E0E12', '#22232A'), A: ('#C8922E', '#EDBA4E'),
           A2: ('#D9A441', None), M: ('#4A4D57', None), E: ('#2CF2FF', '#DDFFFF'),
           T: ('#C04BFF', '#F7DDFF'), G: ('#1B1C22', None), N: ('#FF2BD6', '#FF8CEB')}
    pts = {
        'muzzle_main': {'part': 'upper', 'x': 44, 'y': 37.5, 'z': 4.5, 'dir_deg': 0, 'note': 'neon blaster (right arm)'},
        'muzzle_alt': {'part': 'upper', 'x': 47.5, 'y': 9.5, 'z': 4, 'dir_deg': 0, 'note': 'light-blade tip, melee arc origin (left arm)'},
        'thrusters_upper': [{'x': 3.5, 'y': 23.5, 'z': 8.5, 'dir': 'back'}],
        'thrusters_lower': [{'x': 9.5, 'y': 12, 'z': 10, 'dir': 'back_down'}, {'x': 9.5, 'y': 35, 'z': 10, 'dir': 'back_down'}],
        'eye': {'part': 'upper', 'x': 32.5, 'y': 23.5, 'z': 17},
        'cockpit': {'part': 'upper', 'x': 34.5, 'y': 23.5, 'z': 9},
    }
    meta = dict(id='concept_c_cyber', code='C', name_en='CYBER HUNTER', name_zh='暗黑赛博 · 黑金霓虹猎手',
                callsign='WRAITH-C', outline='#3A1240',
                tagline_en='Matte black + gold trim, magenta neon veins, light blade + neon blaster, digitigrade legs',
                tagline_zh='哑光黑 + 鎏金描边 + 品红/青霓虹纹路，反关节猎手腿，左光刃 + 右霓虹炮，流线单喷口 + 背鳍',
                stats=dict(hp='low', speed='very high', jump='fast blink-hop'))
    return lo, up, pal, pts, meta


def drone_cells():
    """WRAITH drone, 12x12x5 canvas, pivot (6,6), nose +X. Returns [(x, y, z, mat)]."""
    out = []
    for x in range(4, 8):
        for y in range(4, 8):
            out.append((x, y, 0, F))
    for x in range(2, 10):
        hw = int(round((9 - x) * 3 / 7))
        for y in range(5 - hw, 7 + hw):
            out.append((x, y, 1, A if (x <= 3 and y in (5 - hw, 6 + hw)) else P))
    for x in range(3, 10):
        for y in ((4, 5, 6, 7) if x <= 6 else (5, 6)):
            out.append((x, y, 2, P))
    out += [(10, 5, 2, N), (10, 6, 2, N), (2, 5, 2, N), (2, 6, 2, N)]
    for x in range(3, 9):
        out += [(x, 5, 3, S), (x, 6, 3, S)]
    out += [(6, 5, 3, N), (6, 6, 3, N), (3, 5, 4, S), (3, 6, 4, S), (4, 5, 4, S), (4, 6, 4, S)]
    return out


# ===================================================================== build
def build(fn):
    lo, up, pal, pts, meta = fn()
    mats = {}
    used_ids = set(np.unique(lo.m).tolist()) | set(np.unique(up.m).tolist())
    for mid, (base, hi) in pal.items():
        if mid not in used_ids:
            continue
        mats[mid] = {'name': MAT_KEYS[mid], 'emissive': mid in EMISSIVE,
                     'tones': make_tones(base, emissive=mid in EMISSIVE, hi=hi)}
    for th in pts['thrusters_lower']:
        th['z'] = round(lo.zc(th['z']), 1)
    lo_s = bake(lo, mats, z_floor_dark=1)
    up_s = bake(up, mats, z_floor_dark=0)
    return dict(lo=lo_s, up=up_s, mats=mats, pts=pts, meta=meta, L=lo.Z, U=up.Z,
                outline=hex2rgb(meta['outline']))


def flames(c, ang, zb_up, lean, length=9):
    """Thruster plume voxels (world-centred), pointing back/down."""
    cols = [hex2rgb(c['mats'][T]['tones']['hi']), hex2rgb(c['mats'][T]['tones']['base']),
            hex2rgb('#FF5A1F') if c['meta']['code'] == 'A' else
            (hex2rgb('#2B7BFF') if c['meta']['code'] == 'B' else hex2rgb('#7A1CFF'))]
    pts, col = [], []
    def plume(x, y, z, dx, dz, n, r0):
        for i in range(n):
            r = r0 * (1 - i / (n + 1)) + 0.4
            cx, cz = x + dx * i, z + dz * i
            for oy in np.arange(-r, r + 0.01, 0.5):
                for oz in np.arange(-r, r + 0.01, 0.5):
                    if oy * oy + oz * oz <= r * r:
                        t = i / n
                        rr = (oy * oy + oz * oz) / (r * r)
                        ci = 0 if (t < 0.45 and rr < 0.35) else (1 if (t < 0.75 and rr < 0.8) else 2)
                        pts.append((cx, y + oy, cz + oz)); col.append(cols[ci] + (255,))
    for th in c['pts']['thrusters_upper']:
        plume(th['x'] - W / 2, th['y'] - H / 2, th['z'] + zb_up, -0.5, -0.9, length + 5, 2.4)
    for th in c['pts']['thrusters_lower']:
        plume(th['x'] - W / 2, th['y'] - H / 2, th['z'] + zb_up - c['L'], -0.2, -1.0, length + 9, 2.0)
    p = np.array(pts, float)
    ca, sa = math.cos(ang), math.sin(ang)
    x = p[:, 0] * ca - p[:, 1] * sa + p[:, 2] * lean * ca
    y = p[:, 0] * sa + p[:, 1] * ca + p[:, 2] * lean * sa
    z = p[:, 2]
    keep = z >= 0
    return np.stack([x, y, z], 1)[keep], np.array(col, np.uint8)[keep]


def view(c, kind, leg=0.0, aim=None, k=K):
    aim = leg if aim is None else aim
    r = lambda d: math.radians(d)
    o = c['outline']
    if kind == 'top':
        img, org = render([(c['lo'], r(leg), 0), (c['up'], r(aim), c['L'])], k=k, squash=1.0, step=0.0,
                          outline=o, shadow=None)
    elif kind == 'side':
        img, org = render([(c['lo'], r(leg), 0), (c['up'], r(aim), c['L'])], k=k, squash=0.0, step=1.0, outline=o)
    elif kind == 'obl':
        img, org = render([(c['lo'], r(leg), 0), (c['up'], r(aim), c['L'])], k=k, outline=o,
                          shadow=(19, 110), **OBL)
    elif kind == 'boost':
        lift, lean = 16, 0.12
        ex = flames(c, r(leg), c['L'] + lift, lean)
        img, org = render([(c['lo'], r(leg), lift), (c['up'], r(aim), c['L'] + lift)], k=k, outline=o,
                          lean=lean, extra=[ex], shadow=(14, 90), **OBL)
    return img


# ===================================================================== export

def export(c):
    meta = c['meta']
    d = os.path.join(ROOT, 'mecha', meta['id'])
    os.makedirs(d, exist_ok=True)
    strip(c['lo']).save(os.path.join(d, 'lower_slices.png'))
    strip(c['up']).save(os.path.join(d, 'upper_slices.png'))
    palette = {}
    for mid, m in c['mats'].items():
        palette[m['name']] = {'emissive': m['emissive'], **m['tones']}
    used = sorted({tuple(px) for s in (c['lo'], c['up']) for px in s[s[..., 3] > 0][:, :3].tolist()})
    spec = {
        'id': meta['id'], 'concept': meta['code'], 'name_en': meta['name_en'], 'name_zh': meta['name_zh'],
        'callsign': meta['callsign'], 'tagline_zh': meta['tagline_zh'], 'tagline_en': meta['tagline_en'],
        'generator': 'assets/scripts/mecha_concepts.py',
        'slice': {'width': W, 'height': H, 'layout': 'horizontal strip, layer 0 (bottom) leftmost',
                  'facing': '+X (slice image right) = heading 0 rad; image row grows to the mech RIGHT side',
                  'pivot': [W / 2, H / 2], 'filter': 'nearest (imageSmoothingEnabled=false)'},
        'lower': {'file': 'lower_slices.png', 'layers': c['L'], 'z_base': 0,
                  'rotates_with': 'move direction (legs heading)', 'contains': 'feet, legs, hip, leg thrusters, waist turntable'},
        'upper': {'file': 'upper_slices.png', 'layers': c['U'], 'mount_z': c['L'],
                  'mount_pivot': [W / 2, H / 2], 'rotates_with': 'aim direction (mouse / right stick)',
                  'contains': 'torso/cockpit, pauldrons, head/visor, jetpack, both arm weapons'},
        'total_layers': c['L'] + c['U'],
        'render': {'layerStep_px': 1.0, 'layerStep_oblique_45': OBL['step'], 'ground_squash_oblique': OBL['squash'],
                   'draw_order': 'shadow -> lower layers 0..L-1 -> upper layers 0..U-1 (upper drawn at z = mount_z + i)',
                   'outline_color': meta['outline'], 'shadow': {'color': '#000000', 'alpha': 0.42, 'radius_px': 19}},
        'points': c['pts'],
        'points_note': 'x,y = slice pixel coords (pivot = 24,24, +x forward); z = layer index inside that part. '
                       'World: rotate (x-24, y-24) by the part heading, then height = part z_base + z.',
        'gameplay_hint': meta['stats'],
        'jump': {'suggested_lift_layers': 16, 'lean_per_layer': 0.12, 'flame_colors': [
            c['mats'][T]['tones']['hi'], c['mats'][T]['tones']['base']]},
        'palette': palette,
        'palette_used_count': len(used),
    }
    with open(os.path.join(d, 'spec.json'), 'w') as f:
        json.dump(spec, f, ensure_ascii=False, indent=2)
    return d


# ===================================================================== sheets
WHITE, DIM, CYAN = (236, 240, 246, 255), (150, 160, 178, 255), (120, 220, 255, 255)


def label(d, xy, text, size=18, fill=WHITE, anchor='la', bold=True):
    d.text(xy, text, font=font(size, bold), fill=fill, anchor=anchor)


def swatches(img, x, y, c, size=26, cols=10):
    d = ImageDraw.Draw(img)
    order = [P, S, F, A, A2, M, E, T, N]
    seen, i = set(), 0
    for mid in order:
        if mid not in c['mats']:
            continue
        t = c['mats'][mid]['tones']
        key = t['base']
        if key in seen:
            continue
        seen.add(key)
        cx, cy = x + (i % cols) * (size + 8), y + (i // cols) * (size + 30)
        d.rectangle([cx, cy, cx + size, cy + size], fill=hex2rgb(t['base']) + (255,), outline=(0, 0, 0, 255))
        d.rectangle([cx, cy, cx + size, cy + 6], fill=hex2rgb(t['hi']) + (255,))
        d.rectangle([cx, cy + size - 6, cx + size, cy + size], fill=hex2rgb(t['shade']) + (255,))
        i += 1
    return i


def panel(img, box, title):
    d = ImageDraw.Draw(img)
    d.rounded_rectangle(box, 10, fill=(22, 26, 36, 235), outline=(52, 62, 84, 255), width=2)
    label(d, (box[0] + 14, box[1] + 10), title, 17, CYAN)


def concept_preview(c):
    meta = c['meta']
    Wd, Hd = 2400, 1800
    img = grid_bg(Wd, Hd)
    d = ImageDraw.Draw(img)
    label(d, (40, 26), f"CONCEPT {meta['code']} · {meta['name_en']}", 40)
    label(d, (40, 82), f"{meta['name_zh']}   |   {meta['callsign']}", 24, (255, 214, 120, 255))
    label(d, (40, 118), meta['tagline_zh'], 20, DIM, bold=False)
    label(d, (Wd - 40, 40), f"slices {W}x{H}px · lower {c['L']} + upper {c['U']} layers · mount_z {c['L']}",
          20, DIM, anchor='ra')
    label(d, (Wd - 40, 72), "sprite-stack voxel render · nearest-neighbour · 4 px per voxel", 18, DIM, anchor='ra')
    # row 1
    y0 = 160
    boxes = [(40, y0, 520, y0 + 560, 'TOP-DOWN 俯视 ×2 (facing →)', view(c, 'top'), 2 * UP),
             (540, y0, 1040, y0 + 560, 'SIDE PROFILE 侧面 ×2 (facing →)', view(c, 'side'), 2 * UP),
             (1060, y0, 1660, y0 + 560, 'JUMP / BOOST 起跳喷射 (lift 16L, lean)', view(c, 'boost', 20), UP),
             ]
    for x0_, y0_, x1_, y1_, t, im, sc in boxes:
        panel(img, (x0_, y0_, x1_, y1_), t)
        paste_center(img, upscale(im, sc), (x0_ + x1_) // 2, (y0_ + y1_) // 2 + 14)
    # aim split panel
    ax0, ax1 = 1680, Wd - 40
    panel(img, (ax0, y0, ax1, y0 + 560), 'AIM ≠ MOVE  上下半身独立旋转 (legs 45°)')
    for i, aim in enumerate((-15, 105)):
        im = upscale(view(c, 'obl', 45, aim), UP)
        cx = ax0 + 175 + i * 340
        paste_center(img, im, cx, y0 + 300)
        label(d, (cx, y0 + 520), f"legs 45° / torso {aim % 360}°", 17, DIM, anchor='mm')
    # row 2: 8 headings
    y1 = 740
    panel(img, (40, y1, Wd - 40, y1 + 470), 'OBLIQUE 斜 45° · 8 HEADINGS 8 朝向 (layerStep 1.0, squash 0.6)')
    for i in range(8):
        ang = i * 45
        im = upscale(view(c, 'obl', ang), UP)
        cx = 40 + 145 + i * 290
        paste_center(img, im, cx, y1 + 240)
        label(d, (cx, y1 + 440), f"{ang}°", 18, WHITE, anchor='mm')
    # row 3: strips + palette
    y2 = 1230
    panel(img, (40, y2, 1720, Hd - 30), 'SLICE STRIPS 切片条 (layer 0 = bottom → top, shown ×2, wrapped)')
    lo_im = upscale(strip(c['lo']), 1)
    up_im = upscale(strip(c['up']), 1)
    # wrap strips into rows that fit
    def draw_strip(sl, x, y, lab, maxw=1640, s=2):
        Z = sl.shape[0]
        tw, th = W * s, H * s
        per_row = maxw // (tw + 6)
        label(d, (x, y), lab, 15, DIM)
        for z in range(Z):
            r, cidx = divmod(z, per_row)
            tile = upscale(Image.fromarray(sl[z], 'RGBA'), s)
            px, py = x + cidx * (tw + 6), y + 24 + r * (th + 22)
            d.rectangle([px - 1, py - 1, px + tw, py + th], fill=(14, 16, 22, 255), outline=(44, 52, 70, 255))
            img.alpha_composite(tile, (px, py))
            label(d, (px + tw // 2, py + th + 2), f"L{z:02d}", 12, DIM, anchor='ma', bold=False)
        return y + 24 + ((Z - 1) // per_row + 1) * (th + 22)
    yy = draw_strip(c['lo'], 60, y2 + 40, f"lower_slices.png  ({c['L']} layers, {W * c['L']}x{H})")
    draw_strip(c['up'], 60, yy + 8, f"upper_slices.png  ({c['U']} layers, {W * c['U']}x{H}) · drawn from z = {c['L']}")
    panel(img, (1740, y2, Wd - 40, Hd - 30), 'PALETTE 配色板 (hi / base / shade)')
    names = []
    for mid in [P, S, F, A, A2, M, E, T, G, N]:
        if mid not in c['mats']:
            continue
        t = c['mats'][mid]['tones']['base']
        if t not in [n[1] for n in names]:
            names.append((MAT_KEYS[mid], t))
    for i, (n, hx) in enumerate(names):
        cx, cy = 1760 + (i % 3) * 205, y2 + 50 + (i // 3) * 82
        tones = [c['mats'][m]['tones'] for m in c['mats'] if c['mats'][m]['tones']['base'] == hx][0]
        d.rectangle([cx, cy, cx + 54, cy + 54], fill=hex2rgb(hx) + (255,), outline=(0, 0, 0, 255), width=2)
        d.rectangle([cx + 2, cy + 2, cx + 52, cy + 14], fill=hex2rgb(tones['hi']) + (255,))
        d.rectangle([cx + 2, cy + 42, cx + 52, cy + 52], fill=hex2rgb(tones['shade']) + (255,))
        label(d, (cx + 62, cy + 6), n, 15, WHITE)
        label(d, (cx + 62, cy + 30), hx, 15, DIM, bold=False)
    return img


def overview(cs):
    Wd, row_h, top = 2400, 470, 150
    Hd = top + row_h * len(cs) + 40
    img = grid_bg(Wd, Hd)
    d = ImageDraw.Draw(img)
    label(d, (40, 28), 'MECHA ROGUELIKE · PLAYER MECH CONCEPTS  主角机甲三方案对比', 40)
    label(d, (40, 88), 'Sprite-stacking voxel slices (ref: ach3h/racing-demo) · lower + upper split for move/aim separation · 4 px per voxel, nearest-neighbour',
          20, DIM, bold=False)
    cols = [('TOP-DOWN 俯视 (zoom 1.5)', 'top', 0, None), ('OBLIQUE 45° FRONT', 'obl', 45, None),
            ('OBLIQUE 45° REAR', 'obl', 225, None), ('SIDE 侧面 (zoom 1.5)', 'side', 0, None), ('JUMP / BOOST 喷射', 'boost', 20, None)]
    for r, c in enumerate(cs):
        meta = c['meta']
        y0 = top + r * row_h
        d.rounded_rectangle((30, y0, Wd - 30, y0 + row_h - 16), 14, fill=(20, 24, 34, 230),
                            outline=(60, 72, 98, 255), width=2)
        # info block
        label(d, (56, y0 + 18), meta['code'], 96, (255, 214, 120, 255))
        label(d, (150, y0 + 30), meta['name_en'], 30)
        label(d, (150, y0 + 72), meta['name_zh'], 22, CYAN)
        label(d, (56, y0 + 140), meta['callsign'], 20, DIM)
        # wrap zh tagline
        tag = meta['tagline_zh']; lines, cur = [], ''
        for ch in tag:
            if not cur and lines and ch in '，、。；）)':
                lines[-1] += ch; continue          # no punctuation at line start
            cur += ch
            if font(17, False).getlength(cur) > 380:
                lines.append(cur); cur = ''
        lines.append(cur)
        for i, ln in enumerate(lines):
            label(d, (56, y0 + 176 + i * 26), ln, 17, WHITE, bold=False)
        label(d, (56, y0 + 290), f"lower {c['L']}L + upper {c['U']}L · {W}x{H}px", 17, DIM)
        swatches(img, 56, y0 + 330, c, size=30, cols=9)
        # views
        x = 480
        widths = [340, 380, 380, 340, 400]
        for (t, kind, ang, aim), wcol in zip(cols, widths):
            sc = 3 if kind in ('top', 'side') else UP
            im = upscale(view(c, kind, ang, aim), sc)
            cx = x + wcol // 2
            paste_center(img, im, cx, y0 + 220)
            if r == 0:
                pass
            label(d, (cx, y0 + row_h - 42), t, 16, DIM, anchor='mm')
            x += wcol + 18
    return img


def main():
    os.makedirs(os.path.join(ROOT, 'previews'), exist_ok=True)
    cs = [build(f) for f in (concept_a, concept_b, concept_c)]
    for c in cs:
        export(c)
        concept_preview(c).save(os.path.join(ROOT, 'previews', f"concept_{c['meta']['code'].lower()}_preview.png"))
        print('ok', c['meta']['id'])
    overview(cs).save(os.path.join(ROOT, 'previews', 'mecha_concepts.png'))
    print('ok overview')


if __name__ == '__main__':
    main()
