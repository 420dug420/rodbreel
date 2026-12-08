#!/usr/bin/env python3
"""Depth stack (?depth=2): split a fishing field's under-plate into the lakebed (Z 0) and submerged structure (Z 0.25).
  bed.png    = 00-water + 05-still-bottom + 18-pad-shade + 20-shadow       (opaque)
  struct.png = 10-submerged + 15-underwater-cover                            (alpha)
  python3 tools/split-layers.py <handoff> <spot> [<spot> ...]"""
import sys, json
from pathlib import Path
from PIL import Image
SRC = Path(sys.argv[1]); A = Path(__file__).resolve().parent.parent / 'assets' / 'scenes'
idx = json.loads((SRC / 'scene-index.json').read_text())['scenes']
for s in idx:
    if s['spot_id'] not in sys.argv[2:]: continue
    f = SRC / s['folder']; key = 'l1_' + s['folder'].split('fishing/')[1].replace('/', '_'); L = s['layers']
    Ld = lambda n: Image.open(f / n).convert('RGBA')
    bed = Ld('00-water.png')
    for n in ('05-still-bottom.png', '18-pad-shade.png', '20-shadow.png'):
        if n in L: bed.alpha_composite(Ld(n))
    st = Image.new('RGBA', bed.size)
    for n in ('10-submerged.png', '15-underwater-cover.png'):
        if n in L: st.alpha_composite(Ld(n))
    bed.convert('RGB').save(A / key / 'bed.png', optimize=True); st.save(A / key / 'struct.png', optimize=True)
    print(key)
