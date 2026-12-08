#!/usr/bin/env python3
"""ROM bass surface events → assets/fish_rom/surface_{small,medium,large}.png + surface.json.
Per size: shake (4 head-shake frames in the splash), emerge (bursting out), arcs (in the air, lateral jump),
dive (nose back down), splash (going back in), drops (after-splash). x ranges are sheet pixels (Gorsal's rip)."""
import json
import numpy as np
from PIL import Image
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
S = np.array(Image.open(ROOT / 'assets/_ref/rom_fish_sheet.png').convert('RGB'))
MAG = (S[..., 0] == 255) & (S[..., 1] == 0) & (S[..., 2] == 255)
SIZES = {
  'small':  {'shake': ((1592, 1631), [(5, 27), (39, 63), (72, 96), (104, 127)]),
             'jump':  ((1592, 1631), {'emerge': [(137, 161)], 'arcs': [(161, 194), (194, 222), (224, 255)], 'dive': [(263, 288)], 'down': [(295, 317)], 'splash': [(323, 347)], 'drops': [(350, 382)]})},
  'medium': {'shake': ((1632, 1684), [(5, 35), (41, 76), (86, 120), (133, 168)]),
             'jump':  ((1632, 1684), {'emerge': [(181, 216)], 'arcs': [(216, 257), (264, 312), (320, 366)], 'dive': [(369, 408)], 'splash': [(412, 440)], 'drops': [(455, 495)]})},
  'large':  {'shake': ((1687, 1732), [(1, 43), (57, 112), (117, 164), (171, 236)]),
             'jump':  ((1742, 1834), {'emerge': [(1, 49)], 'arcs': [(49, 105), (105, 171), (171, 232), (238, 288)], 'dive': [(293, 339)], 'splash': [(347, 403)], 'drops': [(404, 416)]})},
}
def cut(y0, y1, x0, x1):
    a = ~MAG[y0:y1, x0:x1]
    if y0 >= 1740: a[:, max(0, 440 - x0):] &= False if x1 > 440 and y0 > 1755 else a[:, max(0, 440 - x0):]
    ys, xs = np.nonzero(a)
    if not len(ys): return None
    t, b, l, r = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    return np.dstack([S[y0:y1, x0:x1][t:b, l:r], a[t:b, l:r] * 255]).astype(np.uint8)
meta = {}
for size, d in SIZES.items():
    frames = []
    (y0, y1), xs = d['shake']; clips = {'shake': [cut(y0, y1, *x) for x in xs]}
    (y0, y1), parts = d['jump']
    for k, xs in parts.items(): clips[k] = [f for f in (cut(y0, y1, *x) for x in xs) if f is not None]
    W = sum(f.shape[1] + 2 for v in clips.values() for f in v); H = max(f.shape[0] for v in clips.values() for f in v)
    atlas = np.zeros((H, W, 4), np.uint8); x = 0; m = {}
    for k, v in clips.items():
        m[k] = []
        for f in v:
            h, w = f.shape[:2]; atlas[:h, x:x + w] = f; m[k].append({'x': x, 'y': 0, 'w': w, 'h': h}); x += w + 2
    Image.fromarray(atlas, 'RGBA').save(ROOT / f'assets/fish_rom/surface_{size}.png', optimize=True)
    meta[size] = m; print(size, {k: len(v) for k, v in m.items()})
(ROOT / 'assets/fish_rom/surface.json').write_text(json.dumps(meta))
