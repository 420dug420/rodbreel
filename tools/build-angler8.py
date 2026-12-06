# Builds assets/angler8/ from the artist's two packs (Angler-Directional-Rod-Sprites, Angler-Pull-and-Reel):
# every character is split into body (back + front layers) and head, so any head can sit on any outfit.
# Head = the character's head-only colours (found in the top 19 rows of its N frame 1, minus colours seen below
# the neck), so brims and long hair go with the head. Body pixels in the upper part of the head's own box (raised
# arms, hands, rod) form the front layer, drawn over whatever head is placed.
# Run: python3 tools/build-angler8.py <dir pack folder> <pull pack folder>
import sys, os, json
import numpy as np
from PIL import Image
D, P = sys.argv[1].rstrip('/') + '/', sys.argv[2].rstrip('/') + '/'
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'angler8')
DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
WX, WY, WW, WH = 15, 11, 194, 142          # crop window inside the 224x192 cells (covers every frame of every character)
PIV = [112 - WX, 117 - WY]                 # feet, bottom centre, in window coords
HC = [70, 68]                              # head cell
FRAMES = [f'{d}{c}' for d in DIRS for c in range(4)] + [f'{d}p{i}' for d in DIRS for i in range(10)]
COLS = 16
key = lambda a: (a[..., 0].astype(np.int64) << 16) | (a[..., 1].astype(np.int64) << 8) | a[..., 2]
def cells(ch):
    out = {}
    a = np.array(Image.open(D + ch + '.png').convert('RGBA'))
    for r, d in enumerate(DIRS):
        for c in range(4): out[f'{d}{c}'] = a[r * 192:(r + 1) * 192, c * 224:(c + 1) * 224]
        b = np.array(Image.open(f'{P}{ch}/{d}.png').convert('RGBA'))
        for i in range(10): rr, cc = divmod(i, 6); out[f'{d}p{i}'] = b[rr * 192:(rr + 1) * 192, cc * 224:(cc + 1) * 224]
    return out
def palette(ref):
    al = ref[..., 3] > 0; rows = al.sum(1); top = next(y for y in range(192) if rows[y] >= 5); neck = top + 19
    k = key(ref); return set(k[:neck][al[:neck]].tolist()) - set(k[neck + 4:][al[neck + 4:]].tolist())
def split(cell, hp):
    al = cell[..., 3] > 0; m = al & np.isin(key(cell), list(hp)); ys, xs = np.where(m)
    if len(ys) < 10: return None
    cy, cx = np.median(ys), np.median(xs); far = (np.abs(ys - cy) > 30) | (np.abs(xs - cx) > 30); m[ys[far], xs[far]] = False
    return m
os.makedirs(OUT + '/body', exist_ok=True); os.makedirs(OUT + '/head', exist_ok=True)
roster = json.load(open(os.path.join(os.path.dirname(__file__), '..', 'assets', 'players', 'roster.json')))['roster']
meta = {'cell': [WW, WH], 'pivot': PIV, 'headCell': HC, 'cols': COLS, 'frames': FRAMES, 'head': {}}
rows = (len(FRAMES) + COLS - 1) // COLS
for a in roster:
    for cw in a['colorways']:
        ch = f"{a['id']}-{a['torso_id']}-{cw}"
        if not os.path.exists(D + ch + '.png'): print('missing', ch); continue
        cl = cells(ch); hp = palette(cl['N0'])
        back = np.zeros((rows * WH, COLS * WW, 4), np.uint8); front = back.copy(); head = np.zeros((rows * HC[1], COLS * HC[0], 4), np.uint8)
        anchors = []
        for i, f in enumerate(FRAMES):
            cell = cl[f]; m = split(cell, hp); r, c = divmod(i, COLS)
            win = lambda a: a[WY:WY + WH, WX:WX + WW]
            if m is None: back[r * WH:(r + 1) * WH, c * WW:(c + 1) * WW] = win(cell); anchors.append(None); continue
            ys, xs = np.where(m); cx, cy = int(round(xs.mean())), int(round(ys.mean()))
            body = cell.copy(); body[m] = 0
            fr = body.copy(); fr[int(ys.min() + (ys.max() - ys.min()) * 0.55):] = 0          # arms / hands / rod above the neck
            bk = body.copy(); bk[fr[..., 3] > 0] = 0
            back[r * WH:(r + 1) * WH, c * WW:(c + 1) * WW] = win(bk); front[r * WH:(r + 1) * WH, c * WW:(c + 1) * WW] = win(fr)
            hd = cell.copy(); hd[~m] = 0
            pad = np.zeros((192 + HC[1], 224 + HC[0], 4), np.uint8); pad[HC[1] // 2:HC[1] // 2 + 192, HC[0] // 2:HC[0] // 2 + 224] = hd
            head[r * HC[1]:(r + 1) * HC[1], c * HC[0]:(c + 1) * HC[0]] = pad[cy:cy + HC[1], cx:cx + HC[0]]
            anchors.append([cx - WX, cy - WY])
        ok, hk = f"{a['torso_id']}_{cw}", f"{a['head_id']}_{cw}"
        Image.fromarray(back).save(f'{OUT}/body/{ok}_back.png', optimize=True); Image.fromarray(front).save(f'{OUT}/body/{ok}_front.png', optimize=True)
        Image.fromarray(head).save(f'{OUT}/head/{hk}.png', optimize=True)
        meta['head'][f"{a['torso_id']}/{cw}"] = anchors
        print(ch)
json.dump(meta, open(OUT + '/meta.json', 'w'), separators=(',', ':'))
