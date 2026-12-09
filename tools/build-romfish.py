#!/usr/bin/env python3
"""ROM bass sprites → assets/fish_rom/ atlas + romfish.json.
Sheet: assets/_ref/rom_fish_sheet.png (Gorsal's rip). Bass blocks (4 rows each, top to bottom):
  steep diagonal (4 swim + 4 turn), shallow diagonal / vertical / horizontal (4 swim + 2 mouth + 3 turn).
Head: top-right on the diagonals, up on the vertical, right on the horizontal. Angle: 0 = head up, clockwise."""
import json, math
import numpy as np
from PIL import Image
from scipy import ndimage
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
S = np.array(Image.open(ROOT / 'assets/_ref/rom_fish_sheet.png').convert('RGB'))
MAG = (S[..., 0] == 255) & (S[..., 1] == 0) & (S[..., 2] == 255)
# explicit row bands (sheet y) per block: steep diag, diag, vertical, horizontal. The large block's vertical and
# horizontal rows touch (y 1064), so the band edge, not connected pieces, decides which row a pixel is in.
BANDS = {'small': [(508, 546), (550, 589), (592, 641), (641, 668)],
         'medium': [(278, 329), (342, 395), (400, 465), (466, 503)],
         'large': [(886, 939), (943, 997), (1000, 1064), (1064, 1095)]}
# the horizontal swim + mouth frames sit nose-to-tail on a fixed grid (they touch, so pieces can't separate them)
HGRID = {'small': 48, 'medium': 64, 'large': 64}
KINDS = [['swim'] * 4 + ['turn'] * 4] + [['swim'] * 4 + ['mouth'] * 2 + ['turn'] * 3] * 3
out_dir = ROOT / 'assets/fish_rom'; out_dir.mkdir(parents=True, exist_ok=True)
meta = {}
def tight(m, y0, x0):
    ys, xs = np.nonzero(m); t, b, l, r = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    return np.dstack([S[y0 + t:y0 + b, x0 + l:x0 + r], m[t:b, l:r] * 255]).astype(np.uint8)
for name, bands in BANDS.items():
    frames_all, rows_meta = [], []
    for r, ((y0, y1), kinds) in enumerate(zip(bands, KINDS)):
        fg = ~MAG[y0:y1]
        pieces = []
        g = HGRID[name] if r == 3 else None
        if g:                                                   # grid cells for the 6 straight frames, pieces after
            for c in range(6): pieces.append(tight(fg[:, c * g:(c + 1) * g], y0, c * g))
            rest = fg.copy(); rest[:, :6 * g] = False
        else: rest = fg
        lab, n = ndimage.label(rest, structure=np.ones((3, 3)))
        objs = sorted([(o, k + 1) for k, o in enumerate(ndimage.find_objects(lab)) if (lab[o] == k + 1).sum() >= 25], key=lambda t: t[0][1].start)
        for o, k in objs:
            m = np.zeros_like(rest); m[o] = lab[o] == k; pieces.append(tight(m, y0, 0))
        assert len(pieces) == len(kinds), (name, r, len(pieces), len(kinds))
        # row heading from the first swim frame (principal axis); head toward the upper / right end
        a0 = pieces[0][..., 3] > 0; yy, xx = np.nonzero(a0); cov = np.cov(np.vstack([xx - xx.mean(), yy - yy.mean()]))
        ev, evec = np.linalg.eigh(cov); vx, vy = evec[:, 1]
        if vy > 0 or (abs(vy) < 1e-6 and vx < 0): vx, vy = -vx, -vy
        if abs(vy) < 0.2: vx, vy = abs(vx), vy
        rows_meta.append({'angle': round(math.atan2(vx, -vy), 4), 'frames': []})
        for img, kind in zip(pieces, kinds): frames_all.append((img, r, kind))
    # pack into one strip atlas per block
    W = sum(f[0].shape[1] + 2 for f in frames_all); H = max(f[0].shape[0] for f in frames_all)
    atlas = np.zeros((H, W, 4), np.uint8); x = 0
    for img, r, kind in frames_all:
        h, w = img.shape[:2]; atlas[:h, x:x + w] = img
        rows_meta[r]['frames'].append({'x': x, 'y': 0, 'w': w, 'h': h, 'kind': kind}); x += w + 2
    Image.fromarray(atlas, 'RGBA').save(out_dir / f'{name}.png', optimize=True)
    meta[name] = rows_meta
    print(name, [(round(math.degrees(r['angle'])), len(r['frames'])) for r in rows_meta])
(out_dir / 'romfish.json').write_text(json.dumps(meta))
