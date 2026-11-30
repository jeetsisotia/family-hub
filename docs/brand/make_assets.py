"""
Makes every SARAH AI icon from ONE master: the owner's approved reference artwork (glass circuit "S", 30 Nov 2026).
Usage: python3 docs/brand/make_assets.py [reference.png]   (default: docs/brand/sara-ai-reference.jpg; the shipped
assets were made from the original 1254 px PNG). Needs Pillow.

Master: the glass tile cut from the reference (1024 px, transparent outside the rounded tile, corner radius 283 px).
Every platform uses the same master, so the S has the same proportions everywhere:
  - in-app logo, web favicon / PWA "any" icons, desktop: the master tile itself;
  - Android adaptive icon (and Play 512): the glass inside the rim, with the S scaled into the 66 dp safe zone and
    the glass blended out to the edges (launchers draw their own mask, so the tile's rim would be cut anyway);
  - Android themed icon: the circuit lines of the S from the same pixels;
  - PWA maskable icon: like Android, inside the 80% safe circle.
"""
import sys, os
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
src = Image.open(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "docs/brand/sara-ai-reference.jpg")).convert("RGB")
assert src.size == (1254, 1254), "expects the 1254 px reference"

# Tile bounds measured on the reference: x 120..1127, y 103..1116, corner radius ~283 px.
S = 1024
cx, cy = (120 + 1127) / 2, (103 + 1116) / 2
tile = src.crop((int(cx - S / 2), int(cy - S / 2), int(cx + S / 2), int(cy + S / 2))).convert("RGBA")
m = Image.new("L", (S * 4, S * 4), 0)
ImageDraw.Draw(m).rounded_rectangle([14 * 4, 14 * 4, (S - 14) * 4, (S - 14) * 4], radius=278 * 4, fill=255)
tile.putalpha(m.resize((S, S), Image.LANCZOS))

inner = src.crop((210, 193, 1038, 1021)).convert("RGBA")  # the glass inside the rim (828 px)


def bedded(img, px=432, frac=66 / 108):
    """Full-bleed square for launcher masks: the same glass, enlarged and softly blurred, as the bed; the sharp glass +
    S centred at [frac] (the 66 dp safe zone) and blended in with a wide radial fade, so no inner panel edge shows."""
    s = int(px * frac)
    big = img.resize((int(px * 1.35), int(px * 1.35)), Image.LANCZOS)
    o = (big.width - px) // 2
    bed = big.crop((o, o, o + px, o + px)).filter(ImageFilter.GaussianBlur(px * 0.07))
    bed = Image.alpha_composite(bed, Image.new("RGBA", (px, px), (8, 14, 48, 135)))
    sharp = img.resize((s, s), Image.LANCZOS)
    f = Image.new("L", (s, s), 0)
    k = s * 0.11
    ImageDraw.Draw(f).ellipse([k * 0.55, k * 0.55, s - k * 0.55, s - k * 0.55], fill=255)
    f = f.filter(ImageFilter.GaussianBlur(k))
    bed.paste(sharp, ((px - s) // 2, (px - s) // 2), f)
    return bed


def mono_lines(img):
    """White circuit lines (alpha) from the bright, saturated pixels of the S."""
    W, H = img.size
    mask = Image.new("L", (W, H), 0)
    p, q = img.convert("RGB").load(), mask.load()
    for y in range(2, 807):
        for x in range(190, 670):
            r, g, b = p[x, y]
            mx, mn = max(r, g, b), min(r, g, b)
            if mx > 165 and mx - mn > 60:
                q[x, y] = min(255, int((mx - 140) * 2.2))
    mask = mask.filter(ImageFilter.MaxFilter(3))
    out = Image.new("RGBA", (W, H), (255, 255, 255, 0))
    out.putalpha(mask)
    return out


def out(rel):
    path = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    return path


adaptive = bedded(inner)
adaptive.convert("RGB").save(out("app/src/main/res/drawable-nodpi/sara_icon_adaptive.png"), optimize=True)
mono = Image.new("RGBA", (432, 432), (0, 0, 0, 0))
s = int(432 * 66 / 108)
mono.alpha_composite(mono_lines(inner).resize((s, s), Image.LANCZOS), ((432 - s) // 2, (432 - s) // 2))
mono.save(out("app/src/main/res/drawable-nodpi/sara_icon_mono.png"), optimize=True)
tile.resize((512, 512), Image.LANCZOS).save(out("app/src/main/res/drawable-nodpi/sara_logo.png"), optimize=True)
for size, name in [(192, "icon-192.png"), (512, "icon-512.png"), (180, "apple-touch-icon.png"), (48, "favicon-48.png")]:
    tile.resize((size, size), Image.LANCZOS).save(out("web/" + name), optimize=True)
o = int(432 * 12 / 108)
adaptive.crop((o, o, 432 - o, 432 - o)).resize((512, 512), Image.LANCZOS).convert("RGB").save(out("web/icon-maskable-512.png"), optimize=True)
o = int(432 * 18 / 108)
adaptive.crop((o, o, 432 - o, 432 - o)).resize((512, 512), Image.LANCZOS).convert("RGB").save(out("docs/brand/sara-ai-play-512.png"), optimize=True)
tile.resize((768, 768), Image.LANCZOS).save(out("docs/brand/sara-ai-icon-768.png"), optimize=True)
print("done")
