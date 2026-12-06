# Esc-menu icons, 24x24, drawn here (our own art): cast, lake, lures, catch, info, options (Ranger Lexi's face), quit.
from PIL import Image, ImageDraw
import os
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'ui'); A = os.path.join(os.path.dirname(__file__), '..', 'assets')
K, D = (12, 16, 20, 255), (40, 30, 24, 255)
def new(): return Image.new('RGBA', (24, 24), (0, 0, 0, 0))
def fit(im, box=22):
    im = im.crop(im.getbbox()); s = box / max(im.size); im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
    out = new(); out.alpha_composite(im, ((24 - im.width) // 2, (24 - im.height) // 2)); return out
# cast: rod with a reel, line down to a lure
im = new(); d = ImageDraw.Draw(im)
d.line([(3, 21), (20, 3)], fill=K, width=3); d.line([(3, 21), (20, 3)], fill=(150, 100, 60, 255), width=1)
d.line([(3, 21), (8, 16)], fill=(70, 60, 50, 255), width=2)
d.ellipse([5, 13, 11, 19], fill=(190, 196, 200, 255), outline=K); d.point((8, 16), fill=K)
d.line([(20, 3), (21, 14)], fill=(220, 230, 230, 255)); d.ellipse([18, 14, 23, 19], fill=(230, 80, 50, 255), outline=K)
im.save(f'{OUT}/icon_cast.png')
# lake: the boat from above
im.close(); fit(Image.open(f'{A}/boat/top.png').convert('RGBA').rotate(-35, expand=True, resample=Image.NEAREST), 23).save(f'{OUT}/icon_lake.png')
# lures: our crankbait sprite
lure = Image.open(f'{A}/lurewater/amber_crankbait.png').convert('RGBA')   # 48x48 frames; row 2 = side view in the air
best = max(((c, r) for r in range(8) for c in range(4)), key=lambda cr: (lambda b: (b[2]-b[0]) if b else 0)(lure.crop((cr[0]*48, cr[1]*48, cr[0]*48+48, cr[1]*48+48)).getbbox()))
fit(lure.crop((best[0]*48, best[1]*48, best[0]*48+48, best[1]*48+48)), 22).save(f'{OUT}/icon_lures.png')
# catch: livewell with a tail sticking out
im = new(); d = ImageDraw.Draw(im)
d.rectangle([2, 10, 21, 21], fill=(60, 120, 90, 255), outline=K); d.rectangle([4, 12, 19, 15], fill=(40, 90, 120, 255))
d.line([(4, 18), (19, 18)], fill=(40, 80, 60, 255))
d.polygon([(10, 11), (14, 11), (17, 3), (13, 6), (12, 2), (11, 6), (7, 3)], fill=(110, 140, 60, 255), outline=K)
im.save(f'{OUT}/icon_catch.png')
# info: clipboard with the standings
im = new(); d = ImageDraw.Draw(im)
d.rectangle([4, 3, 19, 22], fill=(200, 160, 100, 255), outline=K); d.rectangle([6, 5, 17, 20], fill=(240, 236, 220, 255))
d.rectangle([9, 1, 14, 4], fill=(150, 156, 160, 255), outline=K)
for i, w in enumerate([10, 8, 9, 6]): d.line([(7, 8 + i * 3), (7 + w, 8 + i * 3)], fill=(60, 70, 90, 255))
d.rectangle([7, 7, 8, 8], fill=(230, 180, 40, 255))
im.save(f'{OUT}/icon_info.png')
# options: Ranger Lexi's face
fit(Image.open(f'{A}/guide/portraits.png').convert('RGBA').crop((12, 4, 52, 44)), 24).save(f'{OUT}/icon_options.png')
# quit: door with an arrow out
im = new(); d = ImageDraw.Draw(im)
d.rectangle([3, 2, 14, 22], fill=(120, 80, 50, 255), outline=K); d.rectangle([5, 4, 12, 20], fill=(150, 100, 60, 255)); d.point((11, 12), fill=(240, 210, 90, 255))
d.polygon([(14, 10), (19, 10), (19, 7), (23, 12), (19, 17), (19, 14), (14, 14)], fill=(230, 70, 50, 255), outline=K)
im.save(f'{OUT}/icon_quit.png')
print('ok')
