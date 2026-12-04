#!/usr/bin/env python3
"""Generate the 23 SARAH AI page illustrations (web/ai-art/<page>.svg).

Vector art stays sharp at any size and screen density, replacing the small raster crops that looked blurry
when stretched (owner, 4 Dec 2026). Each page uses its accent from sarah-experience-v2.css and its own icon
from sarah-next.mjs (or the fallback icons in sarah-experience-v2.mjs). Deterministic: same input, same files.

    python3 tools/brand/make_page_art.py
"""
import hashlib, math, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parents[2]
WEB = ROOT / "web"
css = (WEB / "sarah-experience-v2.css").read_text(encoding="utf-8")
accents = dict(re.findall(r'body\[data-sarah-page="([a-z]+)"\]\{--page-accent:(#[0-9a-f]{6})', css))
icons = dict(re.findall(r"^\s*([a-z]+):'(.*?)',?$", (WEB / "sarah-next.mjs").read_text(encoding="utf-8"), re.M))
v2 = (WEB / "sarah-experience-v2.mjs").read_text(encoding="utf-8")
for name, d in re.findall(r'^\s*([a-z]+):"(M[^"]*)"', v2, re.M):
    icons.setdefault(name, f'<path d="{d}"/>')

def rng(seed):
    h = hashlib.sha256(seed.encode()).digest()
    i = 0
    while True:
        yield h[i % len(h)] / 255
        i += 1
        if i % len(h) == 0:
            h = hashlib.sha256(h).digest()

def art(page, accent):
    r = rng(page)
    w, h, cx, cy = 600, 420, 330, 210
    traces = []
    for k in range(7):
        y = 40 + k * 55 + next(r) * 20
        x0 = 10 + next(r) * 60
        x1 = x0 + 90 + next(r) * 120
        dy = (next(r) - .5) * 70
        x2 = x1 + 40
        x3 = x2 + 60 + next(r) * 110
        traces.append(f'<path d="M{x0:.0f} {y:.0f}H{x1:.0f}L{x2:.0f} {y+dy:.0f}H{x3:.0f}"/>'
                      f'<circle cx="{x3:.0f}" cy="{y+dy:.0f}" r="4.5" class="n"/>')
    rings = "".join(f'<circle cx="{cx}" cy="{cy}" r="{rad}" opacity="{op}"/>' for rad, op in ((92, .55), (132, .32), (176, .18)))
    ticks = "".join(
        f'<path d="M{cx + 176*math.cos(a):.1f} {cy + 176*math.sin(a):.1f}L{cx + 190*math.cos(a):.1f} {cy + 190*math.sin(a):.1f}"/>'
        for a in (i * math.pi / 12 for i in range(24)))
    icon = icons.get(page) or icons.get("ai")
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" role="img" aria-label="">
<defs>
<radialGradient id="g" cx="{cx/w:.3f}" cy="{cy/h:.3f}" r=".55"><stop offset="0" stop-color="{accent}" stop-opacity=".55"/><stop offset=".55" stop-color="{accent}" stop-opacity=".14"/><stop offset="1" stop-color="{accent}" stop-opacity="0"/></radialGradient>
<linearGradient id="t" x1="0" x2="1"><stop offset="0" stop-color="{accent}" stop-opacity="0"/><stop offset="1" stop-color="{accent}" stop-opacity=".7"/></linearGradient>
<filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>
<style>.n{{fill:{accent}}}</style>
</defs>
<rect width="{w}" height="{h}" fill="url(#g)"/>
<g fill="none" stroke="url(#t)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">{''.join(traces)}</g>
<g fill="none" stroke="{accent}" stroke-width="1.6">{rings}</g>
<g stroke="{accent}" stroke-width="2" opacity=".45" stroke-linecap="round">{ticks}</g>
<circle cx="{cx}" cy="{cy}" r="64" fill="{accent}" fill-opacity=".92" stroke="#fff" stroke-opacity=".35" stroke-width="1.6"/>
<g transform="translate({cx-48} {cy-48}) scale(4)" fill="none" stroke="{accent}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
<g filter="url(#b)" opacity=".9">{icon}</g><g stroke="#fff" stroke-opacity=".92" stroke-width="1.15">{icon}</g></g>
</svg>
'''

out = WEB / "ai-art"
for page, accent in sorted(accents.items()):
    (out / f"{page}.svg").write_text(art(page, accent), encoding="utf-8")
print(f"{len(accents)} illustrations written to {out.relative_to(ROOT)}")
