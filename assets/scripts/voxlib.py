"""voxlib — tiny voxel modelling + sprite-stack export + preview renderer.

Coordinate system (shared by every asset in Mecha Roguelike):
  * voxel volume shape = (Z, Y, X);  Z = layer (0 = ground / bottom),
  * X = forward  (slice image column, facing = image RIGHT = heading 0 rad),
  * Y = lateral  (slice image row; row grows downward = the mech's RIGHT side
    when it faces +X on a y-down canvas),
  * pivot = (W/2, H/2) in pixel-edge coordinates.
Strip layout: horizontal strip, layer 0 (bottom) leftmost -> top layer rightmost
(same as racing-demo slices.png / helicopter strips).
"""
from __future__ import annotations
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFont

# ----------------------------------------------------------------- colour utils

def hex2rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def rgb2hex(c):
    return '#%02X%02X%02X' % tuple(int(v) for v in c)


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def make_tones(base_hex, emissive=False, hi=None, shade=None):
    """5 tones per material: rim, hi, base, shade, dark (hex)."""
    b = hex2rgb(base_hex)
    if emissive:
        h = hex2rgb(hi) if hi else lerp(b, (255, 255, 255), 0.55)
        return {'rim': rgb2hex(h), 'hi': rgb2hex(h), 'base': rgb2hex(b),
                'shade': rgb2hex(b), 'dark': rgb2hex(lerp(b, (0, 0, 0), 0.25))}
    cool = (34, 30, 64)
    h = hex2rgb(hi) if hi else lerp(b, (255, 250, 235), 0.22)
    s = hex2rgb(shade) if shade else lerp(tuple(v * 0.66 for v in b), cool, 0.18)
    return {'rim': rgb2hex(lerp(h, (255, 255, 255), 0.22)), 'hi': rgb2hex(h),
            'base': rgb2hex(b), 'shade': rgb2hex(s),
            'dark': rgb2hex(lerp(tuple(v * 0.45 for v in b), cool, 0.25))}


# ----------------------------------------------------------------- volume

class Vol:
    """Material-id voxel volume. 0 = empty. Mirror axis = Y centre."""

    def __init__(self, W, H, Z, zw=None):
        """zw: optional per-design-layer thickness list. Primitives are authored in
        design layers and stretched to real layers (lets legs get taller without
        re-authoring). Real layer count = sum(zw)."""
        self.zw = list(zw) if zw else None
        if self.zw:
            assert len(self.zw) == Z
            self.zs = np.concatenate([[0], np.cumsum(self.zw)]).astype(int)
            Z = int(self.zs[-1])
        self.W, self.H, self.Z = W, H, Z
        self.m = np.zeros((Z, H, W), np.uint8)
        self.t = np.zeros((Z, H, W), np.uint8)   # optional part tag per voxel (v0.2 --split-parts)
        self.tag = 0

    def zr(self, z0, z1):
        """design layer range -> real layer range (inclusive)."""
        if not self.zw:
            return z0, z1
        n = len(self.zw)
        a = int(self.zs[min(max(z0, 0), n - 1)]) if z0 >= 0 else z0
        b = int(self.zs[min(max(z1, 0), n - 1) + 1]) - 1 if z1 >= 0 else z1
        return a, b

    def zc(self, z):
        """design (float) layer -> real layer centre."""
        if not self.zw:
            return z
        i = int(math.floor(z)); f = z - i
        i = min(max(i, 0), len(self.zw) - 1)
        return float(self.zs[i] + f * self.zw[i])

    def _clip(self, x0, x1, y0, y1, z0, z1):
        return (max(0, z0), min(self.Z, z1 + 1), max(0, y0), min(self.H, y1 + 1),
                max(0, x0), min(self.W, x1 + 1))

    def box(self, x0, x1, y0, y1, z0, z1, mat, mirror=False, only_filled=False):
        """Inclusive box. mirror=True also writes the Y-mirrored copy."""
        z0, z1 = self.zr(z0, z1)
        for (a, b) in ([(y0, y1)] + ([(self.H - 1 - y1, self.H - 1 - y0)] if mirror else [])):
            za, zb, ya, yb, xa, xb = self._clip(x0, x1, a, b, z0, z1)
            if za >= zb or ya >= yb or xa >= xb:
                continue
            sl = self.m[za:zb, ya:yb, xa:xb]
            if only_filled:
                sl[sl > 0] = mat
            else:
                sl[...] = mat
                self.t[za:zb, ya:yb, xa:xb] = self.tag

    def paint(self, *a, **k):
        k['only_filled'] = True
        self.box(*a, **k)

    def ellip(self, cx, cy, cz, rx, ry, rz, mat, mirror=False, only_filled=False):
        assert not self.zw, 'ellip on stretched volume not supported'
        zz, yy, xx = np.mgrid[0:self.Z, 0:self.H, 0:self.W]
        for c in ([cy] + ([self.H - 1 - cy] if mirror else [])):
            mask = ((xx - cx) / rx) ** 2 + ((yy - c) / ry) ** 2 + ((zz - cz) / rz) ** 2 <= 1.0
            if only_filled:
                mask &= self.m > 0
            else:
                self.t[mask] = self.tag
            self.m[mask] = mat

    def cyl(self, cx, cy, r, z0, z1, mat, mirror=False):
        z0, z1 = self.zr(z0, z1)
        yy, xx = np.mgrid[0:self.H, 0:self.W]
        for c in ([cy] + ([self.H - 1 - cy] if mirror else [])):
            mask = (xx + 0.5 - cx) ** 2 + (yy + 0.5 - c) ** 2 <= r * r
            for z in range(max(0, z0), min(self.Z, z1 + 1)):
                self.m[z][mask] = mat
                self.t[z][mask] = self.tag

    def line(self, p0, p1, mat, thick=0, mirror=False):
        """3-D voxel line (inclusive), optional cubic thickness."""
        p0, p1 = np.array(p0, float), np.array(p1, float)
        n = int(max(abs(p1 - p0).max(), 1)) * 2 + 1
        for t in np.linspace(0, 1, n):
            x, y, z = np.round(p0 + (p1 - p0) * t).astype(int)
            self.box(x - thick, x + thick, y - thick, y + thick, z - thick, z + thick, mat, mirror=mirror)

    def wedge(self, x0, x1, y0, y1, z0, z1, mat, taper='top', amount=1.0, mirror=False):
        """Box that narrows in Y toward one end (pauldrons, fins)."""
        for z in range(z0, z1 + 1):
            t = (z - z0) / max(1, z1 - z0)
            if taper == 'top':
                k = int(round(t * amount * (y1 - y0) / 2))
                self.box(x0 + k // 2, x1 - k // 2, y0 + k, y1 - k, z, z, mat, mirror=mirror)


# ----------------------------------------------------------------- baking

def bake(vol: Vol, mats: dict, z_floor_dark=1):
    """Turn material ids into RGBA slices with baked pixel-art tones.

    tones: top-exposed edge -> rim, top-exposed -> hi, bottom-exposed -> dark,
    others (walls) -> base; layers below z_floor_dark -> shade (ground AO).
    Emissive materials ignore lighting (hi on top, base on walls).
    """
    m = vol.m
    Z, H, W = m.shape
    filled = m > 0
    up = np.zeros_like(filled); up[:-1] = filled[1:]
    dn = np.ones_like(filled); dn[1:] = filled[:-1]
    pad = np.pad(filled, ((0, 0), (1, 1), (1, 1)))
    lat_edge = ~(pad[:, :-2, 1:-1] & pad[:, 2:, 1:-1] & pad[:, 1:-1, :-2] & pad[:, 1:-1, 2:])
    top = filled & ~up
    out = np.zeros((Z, H, W, 4), np.uint8)
    for mid, spec in mats.items():
        if mid == 0:
            continue
        sel = m == mid
        t = spec['tones']
        tone = np.full(m.shape, 'base', object)
        if spec.get('emissive'):
            tone[top & ~lat_edge] = 'hi'      # hot core only inside wide glow areas
        else:
            tone[top] = 'hi'
            tone[top & lat_edge] = 'rim'
            tone[~top & ~dn] = 'dark'
            zz = np.arange(Z)[:, None, None] < z_floor_dark
            tone[~top & np.broadcast_to(zz, m.shape)] = 'shade'
        for name in ('rim', 'hi', 'base', 'shade', 'dark'):
            s = sel & (tone == name)
            if s.any():
                out[s] = hex2rgb(t[name]) + (255,)
    return out  # (Z,H,W,4)


def strip(slices):
    """(Z,H,W,4) -> horizontal strip image (W*Z, H)."""
    Z, H, W, _ = slices.shape
    img = np.zeros((H, W * Z, 4), np.uint8)
    for z in range(Z):
        img[:, z * W:(z + 1) * W] = slices[z]
    return Image.fromarray(img, 'RGBA')


# ----------------------------------------------------------------- renderer

def collect(slices, z_base=0):
    """List of visible voxels (x, y, z, rgba) from slice stack, pivot-centred coords.
    Fully enclosed voxels are culled (they can never be seen)."""
    Z, H, W, _ = slices.shape
    f = slices[..., 3] > 0
    p = np.pad(f, 1)
    inner = (p[2:, 1:-1, 1:-1] & p[:-2, 1:-1, 1:-1] & p[1:-1, 2:, 1:-1] & p[1:-1, :-2, 1:-1]
             & p[1:-1, 1:-1, 2:] & p[1:-1, 1:-1, :-2])
    zz, yy, xx = np.nonzero(f & ~inner)
    col = slices[zz, yy, xx]
    return np.stack([xx + 0.5 - W / 2, yy + 0.5 - H / 2, zz + z_base], 1).astype(float), col


def render(parts, k=2, squash=0.6, step=0.8, pad=8, outline=(10, 10, 14), lean=0.0,
           shadow=None, extra=None, canvas=None, origin=None):
    """Sprite-stack style z-ordered voxel splat (equivalent to drawing every
    rotated slice bottom->top at y - z*step, each squashed by `squash`).

    parts: list of (slices, heading_rad, z_base). lean = forward shear per layer
    (in voxels, along the part heading) used for the boost pose.
    extra: list of (xyz Nx3 already world-centred, rgba Nx4) e.g. flames.
    Returns RGBA PIL image (tight bbox + pad) and the ground origin pixel.
    """
    P, C = [], []
    for part in parts:
        sl, ang, zb = part[:3]
        offx, offy = part[3] if len(part) > 3 else (0.0, 0.0)   # world offset (voxels)
        p, c = collect(sl, zb)
        ca, sa = math.cos(ang), math.sin(ang)
        x = p[:, 0] * ca - p[:, 1] * sa + offx
        y = p[:, 0] * sa + p[:, 1] * ca + offy
        if lean:
            x = x + (p[:, 2]) * lean * ca
            y = y + (p[:, 2]) * lean * sa
        P.append(np.stack([x, y, p[:, 2]], 1)); C.append(c)
    if extra:
        for p, c in extra:
            P.append(p); C.append(c)
    P = np.concatenate(P); C = np.concatenate(C)
    sx = P[:, 0] * k
    sy = P[:, 1] * k * squash - P[:, 2] * k * step
    rh = max(1, int(math.ceil(k * squash))) + int(math.ceil(k * step))
    rw = k + (1 if squash < 0.99 or True else 0)
    order = np.lexsort((P[:, 1], P[:, 2])) if squash > 0 else np.lexsort((P[:, 2], P[:, 1]))
    if canvas is None:
        x0 = int(math.floor(sx.min())) - pad; y0 = int(math.floor(sy.min())) - pad
        x1 = int(math.ceil(sx.max())) + rw + pad; y1 = int(math.ceil(sy.max())) + rh + pad
        if shadow:
            r = shadow[0] * k
            x0 = min(x0, int(-r) - pad); x1 = max(x1, int(r) + pad)
            y1 = max(y1, int(r * max(squash, 0.3)) + pad)
        Wc, Hc = x1 - x0, y1 - y0
        ox, oy = -x0, -y0
    else:
        Wc, Hc = canvas; ox, oy = origin
    buf = np.zeros((Hc, Wc, 4), np.uint8)
    ix = np.floor(sx + ox).astype(int); iy = np.floor(sy + oy).astype(int)
    for i in order:
        a, b = iy[i], ix[i]
        buf[max(0, a):max(0, a + rh), max(0, b):max(0, b + rw)] = C[i]
    img = Image.fromarray(buf, 'RGBA')
    if outline is not None:
        img = add_outline(img, outline)
    if shadow:
        sh = Image.new('RGBA', img.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(sh)
        r, alpha = shadow[0] * k, shadow[1]
        ry = r * max(squash, 0.25)
        d.ellipse([ox - r, oy - ry, ox + r, oy + ry], fill=(0, 0, 0, alpha))
        sh.alpha_composite(img)
        img = sh
    return img, (ox, oy)


def add_outline(img, col):
    a = np.array(img)
    al = a[..., 3] > 0
    p = np.pad(al, 1)
    nb = p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]
    ring = nb & ~al
    a[ring] = tuple(col) + (255,)
    return Image.fromarray(a, 'RGBA')


def upscale(img, s):
    return img.resize((img.width * s, img.height * s), Image.NEAREST)


# ----------------------------------------------------------------- fonts / sheet helpers

def font(size, bold=True, cjk=True):
    if cjk:
        path = '/usr/share/fonts/opentype/noto/NotoSansCJK-%s.ttc' % ('Bold' if bold else 'Regular')
        for idx in range(6):
            try:
                f = ImageFont.truetype(path, size, index=idx)
                if 'SC' in ' '.join(f.getname()):
                    return f
            except OSError:
                break
    return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf' % ('-Bold' if bold else ''), size)


def grid_bg(w, h, bg=(17, 20, 28), line=(28, 33, 45), major=(36, 43, 58), cell=16):
    img = Image.new('RGBA', (w, h), bg + (255,))
    d = ImageDraw.Draw(img)
    for x in range(0, w, cell):
        d.line([(x, 0), (x, h)], fill=(major if (x // cell) % 4 == 0 else line) + (255,))
    for y in range(0, h, cell):
        d.line([(0, y), (w, y)], fill=(major if (y // cell) % 4 == 0 else line) + (255,))
    return img


def paste_center(dst, src, cx, cy):
    dst.alpha_composite(src, (int(cx - src.width // 2), int(cy - src.height // 2)))
