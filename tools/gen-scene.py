#!/usr/bin/env python3
"""Build a fishing scene from the art bank (no artist), in the game's scene format (assets/scenes/<key>/).
  python3 tools/gen-scene.py <full hand-off folder> <kind: pads|weeds|rocks|dam> <key> [seed]
Water, bottom, ripples and depth come from a template scene of the same kind (the lake's own water); every
prop is placed from the art bank: submerged ribbons and mats, floating pads, reeds, rocks, stumps. The surface and
habitat masks are written from what was placed, so fish logic reads the new scene. 'dam' = a marina scene with
its timber recoloured to grey concrete."""
import json, sys, random, colorsys
from pathlib import Path
from PIL import Image, ImageFilter, ImageEnhance
import numpy as np
SRC = Path(sys.argv[1]); KIND = sys.argv[2]; KEY = sys.argv[3]; R = random.Random(int(sys.argv[4]) if len(sys.argv) > 4 else 7)
ROOT = Path(__file__).resolve().parent.parent; OUT = ROOT / 'assets' / 'scenes' / KEY; OUT.mkdir(parents=True, exist_ok=True)
AB = SRC / 'art-bank'; W, H = 1920, 1536
TEMPLATE = {'pads': 'west_pads/a', 'weeds': 'west_swamp/a', 'rocks': 'southeast_rocks/a', 'dam': 'marina/a', 'wood': 'west_snag/a', 'canopy': 'upstream_deadfall/a'}[KIND]
T = SRC / 'fishing' / TEMPLATE
def bank(prefix): return sorted(p for p in AB.glob(prefix + '-*.png'))
def wl(prefix, side): return sorted(p for p in (AB / 'waterline').glob(f'{prefix}-*-{side}.png'))
def index_grey(a): return Image.fromarray((a * 30).astype(np.uint8))
surface = np.zeros((H, W), np.uint8); habitat = np.zeros((H, W), np.uint8)
under = Image.open(T / '00-water.png').convert('RGBA'); under.alpha_composite(Image.open(T / '05-still-bottom.png').convert('RGBA'))
fixed = Image.new('RGBA', (W, H)); shade = Image.new('RGBA', (W, H)); objs = []
def stamp(layer, im, x, y, piv, surf=None, hab=None, shadow=False):
    x0, y0 = int(x - piv[0]), int(y - piv[1])
    if shadow:                                                        # soft dark drop shadow on the bottom
        a = im.getchannel('A').filter(ImageFilter.GaussianBlur(3)).point(lambda v: v * 0.45)
        sh = Image.new('RGBA', im.size, (8, 24, 28, 0)); sh.putalpha(a); shade.alpha_composite(sh, (x0 + 4, y0 + 6))
    layer.alpha_composite(im, (x0, y0)) if 0 <= x0 and 0 <= y0 and x0 + im.width <= W and y0 + im.height <= H else layer.paste(im, (x0, y0), im)
    if surf is not None:
        m = np.array(im.getchannel('A')) > 60; ys, xs = np.nonzero(m); ys += y0; xs += x0; ok = (ys >= 0) & (ys < H) & (xs >= 0) & (xs < W)
        surface[ys[ok], xs[ok]] = surf
        if hab is not None: habitat[ys[ok], xs[ok]] = hab
def clusters(n, ymin, ymax, spread):
    cs = [(R.uniform(120, W - 120), R.uniform(ymin, ymax)) for _ in range(n)]
    def pt():
        cx, cy = R.choice(cs); return cx + R.gauss(0, spread), cy + R.gauss(0, spread * 0.6)
    return pt
# submerged weed everywhere a little, thicker in the cover zone
sub = Image.new('RGBA', (W, H)); pt = clusters(14, 60, 1380, 150)
for i in range(560 if KIND != 'dam' else 120):
    f = R.choice(bank('ribbon') if R.random() < 0.6 else bank('mat')); im = Image.open(f).convert('RGBA')
    x, y = pt(); stamp(sub, im, x, y, (im.width // 2, im.height // 2), 7, 1)
under.alpha_composite(sub)
if KIND == 'pads':
    pt = clusters(6, 60, 1200, 110)
    for i in range(170):
        f = R.choice(bank('leaf') + bank('pair') + bank('chain') + bank('flower') * 1); im = Image.open(f).convert('RGBA'); x, y = pt()
        stamp(Image.new('RGBA', (W, H)), im, x, y, (im.width // 2, im.height // 2), 3, 2, shadow=True)
        objs.append({'asset': f'scenes/art-bank/{f.stem}', 'x': int(x), 'y': int(y), 'type': 'float', 'pivot': [im.width // 2, im.height // 2], 'feature': f.stem.split('-')[0]})
    rp = clusters(6, 60, 1380, 80)
    for i in range(110):
        f = R.choice(bank('sedge') + bank('cattail')); im = Image.open(f).convert('RGBA'); x, y = rp()
        stamp(Image.new('RGBA', (W, H)), im, x, y, (im.width // 2, im.height - 1), 4, 3)
        objs.append({'asset': f'scenes/art-bank/{f.stem}', 'x': int(x), 'y': int(y), 'type': 'sway', 'pivot': [im.width // 2, im.height - 1], 'feature': f.stem.split('-')[0]})
elif KIND == 'weeds':
    pt = clusters(12, 60, 1380, 70)
    for i in range(380):
        f = R.choice(bank('sedge') * 2 + bank('cattail')); im = Image.open(f).convert('RGBA'); x, y = pt()
        stamp(Image.new('RGBA', (W, H)), im, x, y, (im.width // 2, im.height - 1), 4, 3)
        objs.append({'asset': f'scenes/art-bank/{f.stem}', 'x': int(x), 'y': int(y), 'type': 'sway', 'pivot': [im.width // 2, im.height - 1], 'feature': f.stem.split('-')[0]})
    for i in range(4):
        side = wl('stump', 'below'); k = R.randrange(len(side)); b = Image.open(side[k]).convert('RGBA'); a = Image.open(str(side[k]).replace('-below', '-above')).convert('RGBA')
        x, y = pt(); stamp(under, b, x, y, (b.width // 2, b.height - 2), 5, 4, shadow=True); stamp(fixed, a, x, y, (a.width // 2, a.height - 2))
elif KIND == 'wood':                                             # fallen timber: logs and stumps over the bottom
    pt = clusters(4, 60, 1200, 120)
    for i in range(7):
        f = R.choice(bank('drift') + bank('fork')); im = Image.open(f).convert('RGBA'); x, y = pt()
        stamp(fixed, im, x, y, (im.width // 2, im.height // 2), 5, 4, shadow=True)
    for i in range(5):
        side = wl('stump', 'below'); k = R.randrange(len(side)); b = Image.open(side[k]).convert('RGBA'); a = Image.open(str(side[k]).replace('-below', '-above')).convert('RGBA')
        x, y = pt(); stamp(under, b, x, y, (b.width // 2, b.height - 2), 5, 4, shadow=True); stamp(fixed, a, x, y, (a.width // 2, a.height - 2))
    rp = clusters(4, 60, 1380, 70)
    for i in range(70):
        f = R.choice(bank('sedge')); im = Image.open(f).convert('RGBA'); x, y = rp()
        objs.append({'asset': f'scenes/art-bank/{f.stem}', 'x': int(x), 'y': int(y), 'type': 'sway', 'pivot': [im.width // 2, im.height - 1], 'feature': 'sedge'})
elif KIND == 'canopy':                                           # trees over the water: deep shade from the crowns, a few snags
    from PIL import ImageDraw
    sh = Image.new('L', (W, H)); d = ImageDraw.Draw(sh)
    for i in range(9):
        x, y = R.uniform(100, W - 100), R.uniform(40, 900); rx, ry = R.uniform(160, 320), R.uniform(90, 200)
        d.ellipse([x - rx, y - ry, x + rx, y + ry], fill=110)
    sh = sh.filter(ImageFilter.GaussianBlur(40)); blob = Image.new('RGBA', (W, H), (6, 20, 22, 0)); blob.putalpha(sh); shade.alpha_composite(blob)
    hm = np.array(sh) > 50; habitat[hm] = 5
    pt = clusters(3, 60, 900, 120)
    for i in range(4):
        f = R.choice(bank('drift') + bank('fork')); im = Image.open(f).convert('RGBA'); x, y = pt()
        stamp(fixed, im, x, y, (im.width // 2, im.height // 2), 5, 4, shadow=True)
    rp = clusters(3, 60, 1380, 60)
    for i in range(50):
        f = R.choice(bank('sedge') + bank('cattail')); im = Image.open(f).convert('RGBA'); x, y = rp()
        objs.append({'asset': f'scenes/art-bank/{f.stem}', 'x': int(x), 'y': int(y), 'type': 'sway', 'pivot': [im.width // 2, im.height - 1], 'feature': f.stem.split('-')[0]})
elif KIND in ('rocks', 'dam'):
    if KIND == 'rocks':
        pt = clusters(6, 40, 1250, 110)
        for i in range(40):
            kind = R.choice(['slab'] * 5 + ['granite'] * 2 + ['riprap']); side = wl(kind, 'below'); k = R.randrange(len(side))
            b = Image.open(side[k]).convert('RGBA'); a = Image.open(str(side[k]).replace('-below', '-above')).convert('RGBA'); x, y = pt()
            stamp(under, b, x, y, (b.width // 2, b.height // 2), 2, 6, shadow=True); stamp(fixed, a, x, y, (a.width // 2, a.height // 2))
        rp = clusters(4, 40, 1380, 60)
        for i in range(40):
            f = R.choice(bank('sedge')); im = Image.open(f).convert('RGBA'); x, y = rp()
            objs.append({'asset': f'scenes/art-bank/{f.stem}', 'x': int(x), 'y': int(y), 'type': 'sway', 'pivot': [im.width // 2, im.height - 1], 'feature': 'sedge'})
    else:   # dam: the marina's built layers, timber turned to grey concrete; masks from the marina
        def grey(im):
            a = np.array(im.convert('RGBA')).astype(float); l = a[..., :3] @ [0.3, 0.55, 0.15]
            g = np.clip(l * 0.95 + 18, 0, 255); a[..., 0] = g; a[..., 1] = g * 1.01; a[..., 2] = g * 1.04
            return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
        base = Image.open(T / '00-water.png').convert('RGBA'); base.alpha_composite(Image.open(T / '05-still-bottom.png').convert('RGBA'))
        base.alpha_composite(sub)
        for n in ('15-underwater-cover.png',):
            if (T / n).exists(): base.alpha_composite(grey(Image.open(T / n)))
        for n in ('20-shadow.png',):
            if (T / n).exists(): shade.alpha_composite(Image.open(T / n).convert('RGBA'))
        under = base
        if (T / '30-fixed.png').exists(): fixed = grey(Image.open(T / '30-fixed.png'))
        tm = lambda n: np.frombuffer((im := Image.open(T / n)).tobytes(), dtype=np.uint8).reshape(im.size[1], im.size[0])
        surface = np.maximum(surface, tm('surface-mask.png')); habitat = np.maximum(habitat, tm('habitat-mask.png'))
under.alpha_composite(shade)
under.convert('RGB').save(OUT / 'under.png', optimize=True)
Image.open(T / '00-water.png').convert('RGB').save(OUT / 'water.png', optimize=True)
Image.open(T / '25-surface.png').convert('RGBA').save(OUT / 'ripples.png', optimize=True)
fixed.save(OUT / 'fixed.png', optimize=True)
shade.getchannel('A').save(OUT / 'shade.png', optimize=True)
Image.open(T / 'depth-map.png').convert('L').save(OUT / 'depth.png', optimize=True)
index_grey(surface).save(OUT / 'surface.png'); index_grey(habitat).save(OUT / 'habitat.png')
cl = T / 'cast-layout.json'; meta = {'format': 2, 'source': f'generated:{KIND}', 'size': [W, H], 'objects': objs}
if cl.exists(): L = json.loads(cl.read_text()); meta['anchor'] = L['boat_anchor_px']; meta['targets'] = L.get('cast_targets_px', {})
if KIND == 'dam': meta['anchor'] = [960, 720]                    # boat ~37 ft from the wall
(OUT / 'scene.json').write_text(json.dumps(meta)); print(KEY, len(objs), 'objects')
