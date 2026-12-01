"""Mecha Roguelike v0.2 — 6-part modular mech, built to docs/v02_parts_loot_spec.md §1.3 / §6.1 and
docs/parts_catalog.json (ids + visual fields).

* A/B/C parts are SPLIT from the concept upper volumes (mecha_concepts.py, voxel tags 1..5) after the full
  upper has been baked, so re-compositing the default loadout reproduces the concept upper pixel-for-pixel
  (except the 3 requested redesigns + forced canvas fits, see REPORT['deviations']).
* N (generic military) parts are authored here in the same upper frame and baked on their own.
Coordinates: upper frame = torso canvas (48x48, pivot 24,24), +X forward, +Y = mech right, z = layer.
"""
from __future__ import annotations
import itertools, json, math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from voxlib import Vol, make_tones, bake, hex2rgb
import mecha_concepts as MC
from mecha_concepts import P, S, F, A, A2, M, E, T, G, N, MAT_KEYS, EMISSIVE

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
CAT = json.load(open(os.path.join(ROOT, '..', 'docs', 'parts_catalog.json')))
CATP = {p['id']: p for p in CAT['parts']}
SCALE = 0.5
CANVAS = {'legs': (48, 48, (24, 24)), 'torso': (48, 48, (24, 24)), 'head': (16, 16, (8, 8)),
          'backpack': (24, 32, (20, 16)), 'arm': (32, 24, (8, 12))}
STD_SOCKETS = {'shoulderR': [26, 35, 8], 'shoulderL': [26, 13, 8], 'head': [27, 24, 14], 'back': [13, 24, 5]}
ORDER = ['backpack', 'torso', 'leftArm', 'rightArm', 'head']      # bake order inside the upper composite
DEV = []                                                          # engineering deviations (reported)


def mats_from(pal, used=None):
    return {mid: {'name': MAT_KEYS[mid], 'emissive': mid in EMISSIVE, 'tones': make_tones(b, emissive=mid in EMISSIVE, hi=h)}
            for mid, (b, h) in pal.items() if used is None or mid in used}


# ------------------------------------------------------------------ upper frame -> part local
def to_local(slot, x, y, z, pl=0, sock=STD_SOCKETS, hand='R'):
    if slot == 'torso':
        return x, y, z
    if slot == 'head':
        hx, hy, hz = sock['head']; return x - hx + 8, y - hy + 8, z - hz
    if slot == 'backpack':
        bx, by, bz = sock['back']; return x - bx + 20, y - by + 16, z - (bz - pl)
    if slot == 'arm':
        sx, sy, sz = sock['shoulderR' if hand == 'R' else 'shoulderL']
        ly = y - sy + 12
        return x - sx + 8, (ly if hand == 'R' else 23 - ly), z - (sz - pl)
    raise KeyError(slot)


def split_volume(Sb, m, t, assign, sock):
    """Sb (Z,48,48,4) baked, m material ids, t tags. assign: tag -> (part_id, slot, pl, hand).
    Returns {pid: dict(rgba, mat)} in local canvases + list of voxels moved to the torso."""
    Z = Sb.shape[0]
    zz, yy, xx = np.nonzero(m > 0)
    out, moved = {}, []
    tl = [v[0] for v in assign.values() if v[1] == 'torso']
    torso_id = tl[0] if tl else None
    buckets = {v[0]: [] for v in assign.values()}
    for z, y, x in zip(zz, yy, xx):
        pid, slot, pl, hand = assign[int(t[z, y, x])]
        if slot == 'backpack' and torso_id is not None and x >= sock['back'][0] + 1 and 18 <= y <= 29 and z <= 11:
            pid, slot = torso_id, 'torso'          # standard back seat: torso owns x>=14 behind the spine
        if slot != 'torso':
            W, H, _ = CANVAS[slot]
            lx, ly, lz = to_local(slot, x, y, z, pl, sock, hand)
            if not (0 <= lx < W and 0 <= ly < H and lz >= 0):
                moved.append((pid, int(x), int(y), int(z)))
                if torso_id is None:
                    continue
                pid = torso_id; slot = 'torso'
        if slot == 'torso':
            buckets[pid].append((x, y, z, x, y, z))
        else:
            buckets[pid].append((x, y, z, lx, ly, lz))
    for (pid, slot, pl, hand) in assign.values():
        W, H, _ = CANVAS[slot]
        cells = buckets[pid]
        L = max(c[5] for c in cells) + 1
        rgba = np.zeros((L, H, W, 4), np.uint8); mat = np.zeros((L, H, W), np.uint8)
        for (x, y, z, lx, ly, lz) in cells:
            rgba[lz, ly, lx] = Sb[z, y, x]; mat[lz, ly, lx] = m[z, y, x]
        out[pid] = dict(rgba=rgba, mat=mat)
    return out, moved


def pad_layers(d, L):
    r, m = d['rgba'], d['mat']
    if r.shape[0] < L:
        r = np.concatenate([r, np.zeros((L - r.shape[0],) + r.shape[1:], np.uint8)])
        m = np.concatenate([m, np.zeros((L - m.shape[0],) + m.shape[1:], np.uint8)])
    return dict(rgba=r, mat=m)


# ------------------------------------------------------------------ A / B / C split
CONCEPTS = {
    'A': dict(fn=MC.concept_a, dir='concept_a_industrial', legs='legs_bulwark_stabilizer', torso='torso_bulwark_frame',
              head='head_bulwark_emp', pack='pack_bulwark_jet', L='arm_riot_shield', R='arm_gatling',
              frames={'arm_riot_shield': 2, 'arm_gatling': 2}),
    'B': dict(fn=MC.concept_b, dir='concept_b_vanguard', legs='legs_vanguard_biped', torso='torso_vanguard_core',
              head='head_vanguard_scanner', pack='pack_vanguard_vector', L='arm_micro_missile', R='arm_pulse_rifle', frames={}),
    'C': dict(fn=MC.concept_c, dir='concept_c_cyber', legs='legs_wraith_digitigrade', torso='torso_wraith_shell',
              head='head_wraith_phantom', pack='pack_wraith_drones', L='arm_hf_blade', R='arm_lance_beam',
              frames={'arm_hf_blade': 2, 'pack_wraith_drones': 2}),
}
# pivotLayer actually used (catalog value unless the existing art reaches below layer 0, see DEV)
PL = {'arm_riot_shield': 8, 'arm_gatling': 6, 'arm_micro_missile': 6, 'arm_pulse_rifle': 8, 'arm_hf_blade': 6,
      'arm_lance_beam': 6, 'arm_scatter_cannon': 6,
      'pack_bulwark_jet': 2, 'pack_vanguard_vector': 3, 'pack_wraith_drones': 3, 'pack_missile_nest': 2}


def concept_points(code, lo, pts, sock):
    """Concept spec points (upper frame) -> per-part local points."""
    def loc(slot, p, pl=0, hand='R'):
        x, y, z = to_local(slot, p['x'], p['y'], p['z'], pl, sock, hand)
        return [round(float(x), 2), round(float(y), 2), round(float(z), 2)]
    c = CONCEPTS[code]
    out = {c['legs']: {'thrusters': [[t['x'], t['y'], round(lo.zc(t['z']), 1)] for t in pts['thrusters_lower']]},
           c['torso']: {'cockpit': [pts['cockpit']['x'], pts['cockpit']['y'], pts['cockpit']['z']]},
           c['head']: {'eye': loc('head', pts['eye'])}}
    thr = [dict(t) for t in pts['thrusters_upper']]
    if code == 'B':      # wing-tip nozzles moved 4px inward in v0.2
        for t in thr:
            if t['y'] < 10: t['y'] += 4
            if t['y'] > 38: t['y'] -= 4
    out[c['pack']] = {'thrusters': [loc('backpack', t, PL[c['pack']]) for t in thr]}
    mm = pts['muzzle_main']
    out[c['R']] = {'muzzle': loc('arm', dict(mm, x=46.5, y=39, z=5.5) if code == 'A' else mm, PL[c['R']], 'R')}
    alt = {'A': [dict(x=35.5, y=8, z=6), dict(x=40.5, y=12, z=6)], 'B': [dict(x=35.5, y=4.5, z=6.5)],
           'C': [dict(x=47.5, y=9.5, z=4)]}[code]
    out[c['L']] = {'muzzle': loc('arm', alt[0], PL[c['L']], 'L')}
    if code == 'A':
        out[c['L']]['muzzleFrame1'] = loc('arm', alt[1], PL[c['L']], 'L')
    return out


def build_concept(code):
    c = CONCEPTS[code]
    parts, frames = {}, {}
    nf = 2
    builds = []
    for f in range(nf):
        lo, up, pal, pts, meta = c['fn'](v02=True, f=f)
        used = set(np.unique(lo.m).tolist()) | set(np.unique(up.m).tolist())
        mats = mats_from(pal, used)
        builds.append(dict(lo=lo, up=up, pal=pal, pts=pts, mats=mats, up_s=bake(up, mats, 0), lo_s=bake(lo, mats, 1)))
    sock = dict(STD_SOCKETS)
    assign = {1: (c['torso'], 'torso', 0, 'R'), 2: (c['head'], 'head', 0, 'R'), 3: (c['pack'], 'backpack', PL[c['pack']], 'R'),
              4: (c['L'], 'arm', PL[c['L']], 'L'), 5: (c['R'], 'arm', PL[c['R']], 'R')}
    per_f = []
    for b in builds:
        sp, moved = split_volume(b['up_s'], b['up'].m, b['up'].t, assign, sock)
        per_f.append(sp)
    moved0 = split_volume(builds[0]['up_s'], builds[0]['up'].m, builds[0]['up'].t, assign, sock)[1]
    if moved0:
        mv = {}
        for pid, x, y, z in moved0: mv.setdefault(pid, []).append((x, y, z))
        for pid, cells in mv.items():
            a = np.array(cells)
            DEV.append(f'{pid}: {len(cells)} voxels outside its {CANVAS[CATP[pid]["slot"] if CATP[pid]["slot"] != "arm" else "arm"][:2]} canvas '
                       f'(upper x{a[:,0].min()}–{a[:,0].max()} y{a[:,1].min()}–{a[:,1].max()}) kept on {c["torso"]} (same pixels, no visual change)')
    # assemble part frame lists (frame f taken from build f when the part animates, else build 0)
    for tagv in assign.values():
        pid = tagv[0]
        n = c['frames'].get(pid, 1)
        fr = [per_f[f if n > 1 else 0][pid] for f in range(n)]
        L = max(x['rgba'].shape[0] for x in fr)
        parts[pid] = dict(frames=[pad_layers(x, L) for x in fr], slot=CATP[pid]['slot'], arch=code,
                          pl=PL.get(pid, 0), mats=builds[0]['mats'], sock=sock if tagv[1] == 'torso' else None)
    # legs = concept lower, unchanged
    b0 = builds[0]
    parts[c['legs']] = dict(frames=[dict(rgba=b0['lo_s'], mat=b0['lo'].m.copy())], slot='legs', arch=code, pl=0,
                            mats=b0['mats'], mountLayer=b0['lo'].Z, hoverZ=0)
    pts = concept_points(code, b0['lo'], b0['pts'], sock)
    for pid, d in pts.items():
        parts[pid]['points'] = d
    # identity references
    ref_v02 = b0['up_s']
    lo1, up1, pal1, _, _ = c['fn']()
    ref_v01 = bake(up1, mats_from(pal1, set(np.unique(up1.m).tolist()) | set(np.unique(lo1.m).tolist())), 0)
    return parts, dict(v02=ref_v02, v01=ref_v01, builds=builds)


# ------------------------------------------------------------------ N series (generic military)
N_COMMON = {F: ('#1E2228', None), M: ('#7A808A', None), G: ('#2E5A66', '#7FD9E4')}


def npal(pid, extra=None):
    col = CATP[pid]['visual']['colors']
    pal = dict(N_COMMON)
    pal.update({P: (col['primary'], None), S: (col['secondary'], None), A: (col['accent'], None), E: (col['fx'], None)})
    if extra: pal.update(extra)
    return pal


def raw_disk(v, cx, cy, r, z0, z1, mat):
    yy, xx = np.mgrid[0:v.H, 0:v.W]
    mask = (xx + 0.5 - cx) ** 2 + (yy + 0.5 - cy) ** 2 <= r * r
    for z in range(z0, z1 + 1):
        v.m[z][mask] = mat


def n_hover():
    v = Vol(48, 48, 18)
    for cx in (16, 32):
        for cy in (16, 32):
            v.cyl(cx, cy, 5.5, 1, 3, F)                 # duct housing
            v.cyl(cx, cy, 5.5, 0, 0, E)                 # glowing fan ring (underside)
            v.cyl(cx, cy, 3.5, 0, 0, F); v.cyl(cx, cy, 2.5, 3, 3, M)
    v.box(11, 37, 11, 37, 3, 9, P)                      # armoured skirt
    for (x0, y0) in ((11, 11), (11, 35), (35, 11), (35, 35)):
        v.box(x0, x0 + 2, y0, y0 + 2, 3, 9, 0)          # chamfered corners
        v.box(x0 + (1 if x0 == 11 else 0), x0 + (2 if x0 == 11 else 1), y0 + (1 if y0 == 11 else 0), y0 + (2 if y0 == 11 else 1), 3, 9, P)
    v.paint(11, 37, 11, 37, 7, 7, S)                     # light-grey band
    v.box(38, 38, 19, 28, 5, 6, E)                       # front cyan strip (+X)
    v.box(10, 10, 20, 27, 5, 6, F)
    v.box(13, 35, 13, 35, 10, 10, S)
    v.box(17, 31, 17, 31, 11, 13, F)                     # column
    v.box(15, 33, 15, 33, 14, 15, P); v.paint(15, 33, 15, 33, 15, 15, S)
    raw_disk(v, 24, 24, 6, 16, 17, F); raw_disk(v, 24, 24, 3, 17, 17, M)     # standard hip turntable
    return v


def n_reactor(f):
    v = Vol(48, 48, 15)
    v.cyl(24, 24, 5, 0, 1, F)
    v.box(19, 29, 18, 29, 1, 4, F)
    v.box(16, 33, 14, 33, 4, 11, P)
    v.box(18, 31, 16, 31, 12, 12, P)
    for y0 in (14, 32):                                  # side grilles
        v.box(19, 30, y0, y0 + 1, 6, 10, S)
        for x in range(20, 30, 2):
            v.box(x, x, y0, y0 + 1, 7, 9, E if f else F)
    v.cyl(31, 24, 4, 4, 11, M)                           # reactor housing (exposed on the chest)
    v.cyl(31, 24, 2.6, 5, 12, E if f else A)            # core: orange, glowing when overloaded
    v.box(34, 34, 22, 25, 6, 9, E if f else A)
    v.box(20, 28, 12, 13, 6, 11, F, mirror=True)        # standard shoulder sockets (faces y=12 / y=35)
    v.box(19, 29, 12, 15, 12, 13, M, mirror=True)        # shoulder caps
    v.box(14, 15, 19, 28, 2, 9, F)                       # back socket plate (face x=14)
    v.box(22, 29, 20, 27, 13, 13, F)                     # neck seat (z13)
    v.box(16, 17, 15, 15, 13, 14, M, mirror=True)        # antenna stubs
    return v


def n_salvo(f):
    v = Vol(48, 48, 22)
    v.box(23, 26, 21, 26, 14, 14, F)                     # neck
    v.box(22, 31, 19, 28, 15, 19, P)                     # wide face mask
    v.box(23, 30, 20, 27, 20, 20, S)
    v.box(32, 32, 20, 27, 16, 18, F)
    v.box(32, 33, 23, 24, 16, 17, E)                     # central yellow sensor
    for y0 in (16, 29):                                  # 2x3 side launcher pods
        v.box(22, 30, y0, y0 + 2, 15, 19, S)
        v.box(22, 30, y0, y0 + 2, 15, 15, F)
        for x in (23, 26, 29):
            for y in (y0, y0 + 2):
                if f:
                    v.box(x, x, y, y, 19, 19, F); v.box(x, x, y, y, 18, 18, A)
                else:
                    v.box(x, x, y, y, 19, 19, M)
        if f:
            v.box(21, 21, y0, y0 + 2, 19, 21, S)          # lids flipped up
    return v


def n_chrono():
    v = Vol(48, 48, 24)
    v.box(25, 28, 22, 25, 14, 14, F)
    v.cyl(27, 24, 4, 15, 16, S)
    v.ellip(27, 23.5, 18.5, 3.6, 3.6, 3.6, G)            # transparent canopy
    yy, xx = np.mgrid[0:48, 0:48]
    d = np.sqrt((xx + 0.5 - 27) ** 2 + (yy + 0.5 - 24) ** 2)
    ring = (d <= 7.6) & (d >= 6.0)
    for z in (17, 18):
        v.m[z][ring] = P
    for (x, y) in ((33, 23), (33, 24), (20, 23), (20, 24), (26, 17), (27, 17), (26, 30), (27, 30)):
        v.box(x, x, y, y, 19, 19, E)                     # 4 cyan tick lights
    for (x0, x1, y0, y1) in ((30, 32, 23, 24), (21, 23, 23, 24), (26, 27, 18, 20), (26, 27, 27, 29)):
        v.box(x0, x1, y0, y1, 17, 17, M)                 # spokes
    v.box(26, 27, 23, 24, 22, 23, S)
    return v


def n_scatter():
    v = Vol(48, 48, 14)
    v.box(20, 27, 36, 40, 4, 10, F)                      # shoulder joint (face y=36)
    v.box(21, 30, 37, 42, 2, 8, S)                       # arm body
    v.box(22, 29, 42, 43, 2, 9, P)                       # outer guard plate, black/yellow hazard
    MC.hazard(v, 22, 29, 43, 43, 2, 9, A, P)
    v.box(23, 28, 37, 41, 9, 10, P)                      # square ammo box on top
    MC.hazard(v, 23, 28, 37, 41, 10, 10, A, P)
    for y0 in (37, 40):                                  # short fat twin barrels
        v.box(31, 41, y0, y0 + 2, 3, 7, S)
        v.box(39, 41, y0 + 1, y0 + 1, 4, 6, F)           # bores
    v.box(42, 42, 36, 43, 2, 8, A)                       # square muzzle frame
    v.box(42, 42, 37, 42, 3, 7, F)
    v.box(42, 42, 38, 38, 5, 5, E); v.box(42, 42, 41, 41, 5, 5, E)
    return v


def n_nest(f):
    v = Vol(48, 48, 20)
    v.box(3, 13, 15, 32, 3, 13, P)
    v.paint(3, 12, 15, 15, 5, 11, S); v.paint(3, 12, 32, 32, 5, 11, S)
    v.box(13, 13, 19, 28, 3, 9, F)                       # back contact plate (x=13)
    v.box(4, 12, 16, 31, 14, 16, S)                      # launcher block
    for x in (5, 9):
        for y in (17, 21, 25, 29):
            v.box(x, x + 1, y, y + 1, 15, 16, 0)
            v.box(x, x + 1, y, y + 1, 15, 15, A if f else F)
    if f:
        v.box(3, 3, 16, 31, 17, 18, P)                   # lid hinged open at the back
    else:
        v.box(4, 12, 16, 31, 17, 17, P); v.box(6, 10, 22, 25, 18, 18, M)
    for y0 in (17, 28):
        v.box(1, 2, y0, y0 + 2, 4, 7, M); v.box(1, 1, y0, y0 + 2, 5, 6, E)
    return v


N_PARTS = {
    'legs_skimmer_hover': dict(slot='legs', build=lambda f: n_hover(), frames=1, pl=0),
    'torso_reactor_core': dict(slot='torso', build=n_reactor, frames=2, pl=0),
    'head_tactical_salvo': dict(slot='head', build=n_salvo, frames=2, pl=0),
    'head_chrono_core': dict(slot='head', build=lambda f: n_chrono(), frames=1, pl=0),
    'arm_scatter_cannon': dict(slot='arm', build=lambda f: n_scatter(), frames=1, pl=6),
    'pack_missile_nest': dict(slot='backpack', build=n_nest, frames=2, pl=2),
}
N_POINTS = {
    'legs_skimmer_hover': {'thrusters': [[16, 16, 0], [16, 32, 0], [32, 16, 0], [32, 32, 0]]},
    'torso_reactor_core': {'cockpit': [34.5, 24, 7.5], 'core': [31, 24, 8]},
    'head_tactical_salvo': {'eye': [13.5, 8, 2.5]},
    'head_chrono_core': {'eye': [11.5, 8, 4.5]},
    'arm_scatter_cannon': {'muzzle': [24.5, 16.5, 3], 'muzzles': [[24.5, 15, 3], [24.5, 18, 3]]},
    'pack_missile_nest': {'thrusters': [[8, 10, 3.5], [8, 21, 3.5]], 'launch': [15, 15.5, 15]},
}


def build_n():
    parts = {}
    for pid, d in N_PARTS.items():
        pal = npal(pid)
        frs = []
        for f in range(d['frames']):
            v = d['build'](f)
            used = set(np.unique(v.m).tolist())
            mats = mats_from(pal, used)
            Sb = bake(v, mats, 1 if d['slot'] == 'legs' else 0)
            if d['slot'] == 'legs':
                frs.append(dict(rgba=Sb, mat=v.m.copy()))
            else:
                v.t[v.m > 0] = 9
                sp, moved = split_volume(Sb, v.m, v.t, {9: (pid, d['slot'], d['pl'], 'R'), 0: (pid, d['slot'], d['pl'], 'R')}, STD_SOCKETS) \
                    if d['slot'] != 'torso' else ({pid: dict(rgba=Sb, mat=v.m.copy())}, [])
                assert not moved, (pid, moved[:3])
                frs.append(sp[pid])
        L = max(x['rgba'].shape[0] for x in frs)
        # trim empty top layers
        nz = max(int(np.nonzero(x['mat'].reshape(x['mat'].shape[0], -1).any(1))[0].max()) for x in frs) + 1
        L = nz
        frs = [dict(rgba=x['rgba'][:L], mat=x['mat'][:L]) if x['rgba'].shape[0] >= L else pad_layers(x, L) for x in frs]
        parts[pid] = dict(frames=frs, slot=d['slot'], arch='N', pl=d['pl'], mats=mats_from(pal),
                          sock=dict(STD_SOCKETS) if d['slot'] == 'torso' else None, points=N_POINTS[pid])
        if d['slot'] == 'legs':
            parts[pid].update(mountLayer=L, hoverZ=CATP[pid]['visual'].get('hoverZ', 0))
    return parts


def drone_stack():
    v = Vol(12, 12, 5)
    for (x, y, z, mm) in MC.drone_cells():
        v.box(x, x, y, y, z, z, mm)
    pal = {P: ('#24252B', '#3C3E48'), S: ('#3A3D47', '#575B68'), F: ('#0E0E12', '#22232A'), A: ('#C8922E', '#EDBA4E'), N: ('#FF2BD6', '#FF8CEB')}
    mats = mats_from(pal, set(np.unique(v.m).tolist()))
    return dict(rgba=bake(v, mats, 0), mat=v.m.copy())


# ------------------------------------------------------------------ assembly
def compose(parts, sel, fr=None):
    """sel: legs/torso/head/backpack/leftArm/rightArm -> part id. fr: optional {slotName: frame}.
    Returns legs (rgba, mat), upper (rgba Z,64,64,4 / mat / owner), mountLayer, hoverZ."""
    fr = fr or {}
    lg = parts[sel['legs']]
    legs = lg['frames'][fr.get('legs', 0)]
    to = parts[sel['torso']]; sock = to['sock']
    place = {}
    def put(slot_name, pid, off_fn):
        p = parts[pid]; d = p['frames'][min(fr.get(slot_name, 0), len(p['frames']) - 1)]
        Lz, H, W = d['mat'].shape
        zz, yy, xx = np.nonzero(d['mat'] > 0)
        X, Y, Z = off_fn(xx, yy, zz, p)
        place[slot_name] = (X, Y, Z, d['rgba'][zz, yy, xx], d['mat'][zz, yy, xx])
    put('torso', sel['torso'], lambda x, y, z, p: (x + 8, y + 8, z))
    hx, hy, hz = sock['head']
    put('head', sel['head'], lambda x, y, z, p: (x - 8 + hx + 8, y - 8 + hy + 8, z + hz))
    bx, by, bz = sock['back']
    put('backpack', sel['backpack'], lambda x, y, z, p: (x - 20 + bx + 8, y - 16 + by + 8, z + bz - p['pl']))
    sx, sy, sz = sock['shoulderR']
    put('rightArm', sel['rightArm'], lambda x, y, z, p: (x - 8 + sx + 8, y - 12 + sy + 8, z + sz - p['pl']))
    lx_, ly_, lz_ = sock['shoulderL']
    put('leftArm', sel['leftArm'], lambda x, y, z, p: (x - 8 + lx_ + 8, (23 - y) - 12 + ly_ + 8, z + lz_ - p['pl']))
    Zc = max(int(v[2].max()) + 1 for v in place.values())
    rgba = np.zeros((Zc, 64, 64, 4), np.uint8); mat = np.zeros((Zc, 64, 64), np.uint8); own = np.zeros((Zc, 64, 64), np.uint8)
    masks = {}
    for i, s in enumerate(ORDER):
        X, Y, Z, C, Mm = place[s]
        assert X.min() >= 0 and Y.min() >= 0 and X.max() < 64 and Y.max() < 64 and Z.min() >= 0, (s, sel)
        rgba[Z, Y, X] = C; mat[Z, Y, X] = Mm; own[Z, Y, X] = i + 1
        mk = np.zeros((Zc, 64, 64), bool); mk[Z, Y, X] = True; masks[s] = mk
    return dict(legs=legs, rgba=rgba, mat=mat, own=own, masks=masks, mount=lg['mountLayer'], hover=lg.get('hoverZ', 0))


def dil6(m):
    o = m.copy()
    o[1:] |= m[:-1]; o[:-1] |= m[1:]; o[:, 1:] |= m[:, :-1]; o[:, :-1] |= m[:, 1:]; o[:, :, 1:] |= m[:, :, :-1]; o[:, :, :-1] |= m[:, :, 1:]
    return o


def validate(parts):
    ids = {s: [p for p in parts if parts[p]['slot'] == s] for s in ('legs', 'torso', 'head', 'backpack', 'arm')}
    rep = dict(floating=[], overlaps={}, legs_seat=[], checked=0)
    base = dict(legs=ids['legs'][0], head=ids['head'][0], backpack=ids['backpack'][0], leftArm=ids['arm'][0], rightArm=ids['arm'][1])
    # legs <-> torso: torso waist (layer 0) must sit inside every hip turntable (rotation-safe)
    for lid in ids['legs']:
        top = parts[lid]['frames'][0]['mat'][-1] > 0
        yy, xx = np.nonzero(top); rmin = min(math.hypot(x + .5 - 24, y + .5 - 24) for x, y in zip(xx, yy) if False) if False else None
        for tid in ids['torso']:
            w = parts[tid]['frames'][0]['mat'][0] > 0
            wy, wx = np.nonzero(w)
            rw = max(math.hypot(x + .5 - 24, y + .5 - 24) for x, y in zip(wx, wy))
            disk_ok = all(top[y, x] for y in range(48) for x in range(48) if math.hypot(x + .5 - 24, y + .5 - 24) <= rw)
            if not disk_ok: rep['legs_seat'].append((lid, tid))
    for tid in ids['torso']:
        combos = []
        for h in ids['head']: combos.append(('head', h))
        for b in ids['backpack']: combos.append(('backpack', b))
        for a in ids['arm']:
            combos.append(('rightArm', a)); combos.append(('leftArm', a))
        for slot, pid in combos:
            for f in range(len(parts[pid]['frames'])):
                sel = dict(base, torso=tid); sel[slot] = pid
                c = compose(parts, sel, {slot: f})
                rep['checked'] += 1
                if not (dil6(c['masks'][slot]) & c['masks']['torso']).any():
                    rep['floating'].append((tid, slot, pid, f))
                ov = int((c['masks'][slot] & c['masks']['torso']).sum())
                if ov: rep['overlaps'][f'{tid}+{slot}:{pid}#{f}'] = ov
        # child <-> child (arms vs head / pack / each other)
        for a in ids['arm']:
            for fa in range(len(parts[a]['frames'])):
                for other, oslot in [(x, 'head') for x in ids['head']] + [(x, 'backpack') for x in ids['backpack']] + [(x, 'leftArm') for x in ids['arm']]:
                    for fo in range(len(parts[other]['frames'])):
                        sel = dict(base, torso=tid, rightArm=a); sel[oslot] = other
                        c = compose(parts, sel, {'rightArm': fa, oslot: fo})
                        rep['checked'] += 1
                        ov = int((c['masks']['rightArm'] & c['masks'][oslot]).sum())
                        if ov: rep['overlaps'][f'{tid}|R:{a}#{fa}+{oslot}:{other}#{fo}'] = ov
        for h in ids['head']:
            for b in ids['backpack']:
                sel = dict(base, torso=tid, head=h, backpack=b)
                c = compose(parts, sel); rep['checked'] += 1
                ov = int((c['masks']['head'] & c['masks']['backpack']).sum())
                if ov: rep['overlaps'][f'{tid}|head:{h}+pack:{b}'] = ov
    return rep


def connected_ok(d):
    m = d['mat'] > 0
    seen = np.zeros_like(m); comps = 0
    while True:
        rest = m & ~seen
        if not rest.any(): break
        z, y, x = [int(v[0]) for v in np.nonzero(rest)]
        cur = np.zeros_like(m); cur[z, y, x] = True
        while True:
            nx = cur.copy()
            p = np.pad(cur, 1)
            for dz in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        nx |= p[1 + dz:1 + dz + m.shape[0], 1 + dy:1 + dy + m.shape[1], 1 + dx:1 + dx + m.shape[2]]
            nx &= m
            if (nx == cur).all(): break
            cur = nx
        seen |= cur; comps += 1
    return comps


def build_all():
    parts, refs = {}, {}
    for code in 'ABC':
        p, r = build_concept(code)
        parts.update(p); refs[code] = r
    parts.update(build_n())
    missing = set(CATP) - set(parts)
    assert not missing, missing
    return parts, refs
