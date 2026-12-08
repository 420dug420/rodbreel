#!/usr/bin/env python3
"""Re-import only the Lake 01 fishing scenes (47 fields) from a full hand-off folder, e.g. after a scene / POI
cover update merged over the last full pack. Leaves the lake map, lures, players and shared code alone.

  python3 tools/import-scenes.py /path/to/merged/handoff
"""
import json, shutil, sys
from pathlib import Path
from PIL import Image
SRC = Path(sys.argv[1]).resolve(); ROOT = Path(__file__).resolve().parent.parent; A = ROOT / 'assets'
def copy(src, dst):
    dst.parent.mkdir(parents=True, exist_ok=True); shutil.copyfile(src, dst)
def index_grey(path):
    im = Image.open(path); raw = Image.frombytes('L', im.size, im.tobytes()) if im.mode == 'P' else im.convert('L')
    return raw.point(lambda v: v * 30)
si = SRC / 'scene-index.json'
ab = A / 'scenes' / 'art-bank'; ab.mkdir(parents=True, exist_ok=True)
for f in (SRC / 'art-bank').glob('*.png'): copy(f, ab / f.name)
pools = {}
for s in json.loads(si.read_text())['scenes']:
    folder = SRC / s['folder']; key = 'l1_' + s['folder'].split('fishing/')[1].replace('/', '_')
    pools.setdefault(s['spot_id'], []).append(key)
    out = A / 'scenes' / key; out.mkdir(parents=True, exist_ok=True)
    layers = s['layers']
    inst = json.loads((folder / 'instances.json').read_text()) if (folder / 'instances.json').exists() else []
    if '05-still-bottom.png' in layers:
        # deepwater revision (format 2): static under-plate, clean water for colour sampling, drifting ripple
        # plane, fixed props over the fish, floating / reed instances animated, depth + shade as data.
        Ld = lambda n: Image.open(folder / n).convert('RGBA')
        under = Ld('00-water.png')
        for n in ('05-still-bottom.png', '10-submerged.png', '15-underwater-cover.png', '18-pad-shade.png', '20-shadow.png'):
            if n in layers: under.alpha_composite(Ld(n))
        under.convert('RGB').save(out / 'under.png', optimize=True)
        Ld('00-water.png').convert('RGB').save(out / 'water.png', optimize=True)
        Ld('25-surface.png').save(out / 'ripples.png', optimize=True)
        if '30-fixed.png' in layers: Ld('30-fixed.png').save(out / 'fixed.png', optimize=True)
        shade = Image.new('RGBA', tuple(s['size']), (0, 0, 0, 0))
        for n in ('18-pad-shade.png', '20-shadow.png'):
            if n in layers: shade.alpha_composite(Ld(n))
        shade.getchannel('A').save(out / 'shade.png', optimize=True)
        Image.open(folder / 'depth-map.png').convert('L').save(out / 'depth.png', optimize=True)
        objs = []
        for i in inst:
            kind = {'40-floating': 'float', '50-reeds': 'sway'}.get(i['layer'])
            if not kind: continue
            name = Path(i['sprite']).stem
            objs.append({'asset': f'scenes/art-bank/{name}', 'x': i['xy'][0], 'y': i['xy'][1], 'type': kind, 'pivot': i.get('pivot'), 'feature': i['feature']})
        for m in ('surface', 'habitat'):
            index_grey(folder / f'{m}-mask.png').save(out / f'{m}.png')
        for old in ('base.png', 'shadow.png'):
            if (out / old).exists(): (out / old).unlink()
        meta = {'format': 2, 'source': s['folder'], 'size': s['size'], 'objects': objs}
        cl = folder / 'cast-layout.json'                 # longcast fields: flat world, boat anchor + sample targets
        if cl.exists():
            L = json.loads(cl.read_text()); meta['anchor'] = L['boat_anchor_px']; meta['targets'] = L.get('cast_targets_px', {})
            if s['spot_id'] == 'marina': meta['anchor'] = [960, 720]   # boat ~37 ft from the slip dock (top edge), not 94 ft: the marina is in view
        (out / 'scene.json').write_text(json.dumps(meta))
        continue
    base = Image.open(folder / '00-water.png').convert('RGBA')
    if '10-submerged.png' in layers: base.alpha_composite(Image.open(folder / '10-submerged.png').convert('RGBA'))
    base.convert('RGB').save(out / 'base.png', optimize=True)
    objs = []
    for n, nm in (('20-shadow.png', 'shadow'), ('30-fixed.png', 'fixed')):
        if n in layers: Image.open(folder / n).convert('RGBA').save(out / f'{nm}.png', optimize=True); objs.append({'asset': f'scenes/{key}/{nm}', 'x': 0, 'y': 0, 'type': 'static'})
    for i in inst:
        kind = {'40-floating': 'float', '50-reeds': 'sway'}.get(i['layer'])
        if not kind: continue                      # submerged + fixed come from the flattened layers above
        name = Path(i['sprite']).stem
        objs.append({'asset': f'scenes/art-bank/{name}', 'x': i['xy'][0], 'y': i['xy'][1], 'type': kind, 'pivot': i.get('pivot'), 'feature': i['feature']})
    # masks as exact index*30 greyscale (surface: 0 water,1 land,2 rock,3 floating,4 rooted,5 wood/dock,6 canopy,7 submerged)
    for m in ('surface', 'habitat'):
        index_grey(folder / f'{m}-mask.png').save(out / f'{m}.png')
    (out / 'scene.json').write_text(json.dumps({'source': s['folder'], 'size': s['size'], 'objects': objs}))
print(sum(len(v) for v in pools.values()), 'scenes imported')
