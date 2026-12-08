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
BLOCKS = {'small': (506, 670), 'medium': (276, 504), 'large': (884, 1100)}
KINDS = [['swim'] * 4 + ['turn'] * 4] + [['swim'] * 4 + ['mouth'] * 2 + ['turn'] * 3] * 3
out_dir = ROOT / 'assets/fish_rom'; out_dir.mkdir(parents=True, exist_ok=True)
meta = {}
for name, (y0, y1) in BLOCKS.items():
    fg = ~MAG[y0:y1]; lab, n = ndimage.label(fg, structure=np.ones((3, 3)))
    comps = []
    for i, sl in enumerate(ndimage.find_objects(lab)):
        m = lab[sl] == i + 1
        if m.sum() < 25: continue
        cy, cx = ndimage.center_of_mass(m); comps.append({'sl': sl, 'id': i + 1, 'cy': cy + sl[0].start, 'x0': sl[1].start, 'x1': sl[1].stop})
    # 4 rows: sort by centre y and cut at the 3 biggest gaps
    comps.sort(key=lambda c: c['cy']); ys = [c['cy'] for c in comps]
    gaps = sorted(range(1, len(ys)), key=lambda i: ys[i] - ys[i - 1])[-3:]
    rows, last = [], 0
    for g in sorted(gaps): rows.append(comps[last:g]); last = g
    rows.append(comps[last:])
    frames_all, rows_meta = [], []
    for r, (row, kinds) in enumerate(zip(rows, KINDS)):
        row.sort(key=lambda c: c['x0'])
        pieces = []
        for c in row:
            sl = c['sl']; m = (lab[sl] == c['id'])
            pieces.append((m, sl))
        # split merged pieces (touching frames) at the thinnest column until the count is right
        while len(pieces) < len(kinds):
            k = max(range(len(pieces)), key=lambda i: pieces[i][0].shape[1]); m, sl = pieces[k]; w = m.shape[1]
            col = m.sum(0); lo, hi = int(w * 0.3), int(w * 0.7); cut = lo + int(np.argmin(col[lo:hi]))
            a = (m[:, :cut], (sl[0], slice(sl[1].start, sl[1].start + cut))); b = (m[:, cut:], (sl[0], slice(sl[1].start + cut, sl[1].stop)))
            pieces[k:k + 1] = [a, b]
        assert len(pieces) == len(kinds), (name, r, len(pieces))
        # row heading from the first swim frame (principal axis); head toward the upper / right end
        m0, _ = pieces[0]; yy, xx = np.nonzero(m0); cov = np.cov(np.vstack([xx - xx.mean(), yy - yy.mean()]))
        ev, evec = np.linalg.eigh(cov); vx, vy = evec[:, 1]
        if vy > 0 or (abs(vy) < 1e-6 and vx < 0): vx, vy = -vx, -vy           # point up (screen y negative)
        if abs(vy) < 0.2: vx, vy = abs(vx), vy                                  # horizontal: head right
        ang = math.atan2(vx, -vy)                                                # 0 = up, clockwise
        rows_meta.append({'angle': round(ang, 4), 'frames': []})
        for (m, sl), kind in zip(pieces, kinds):
            ys_, xs_ = np.nonzero(m); t, b, l, rr = ys_.min(), ys_.max() + 1, xs_.min(), xs_.max() + 1
            rgb = S[y0:y1][sl][t:b, l:rr]; a = m[t:b, l:rr]
            frames_all.append((np.dstack([rgb, a * 255]).astype(np.uint8), r, kind))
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
