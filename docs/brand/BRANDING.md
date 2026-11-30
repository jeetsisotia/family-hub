# SARA AI brand

**SARA AI** — Smart Assistant for Real-life Activities · *Your Life. One Intelligence.*

## Logo (final, 30 Nov 2026: the owner's iPhone-style circuit S)
A hexagonal capital **S** built from five parallel circuit-board tracks (1.75 units wide, 3.4 apart, rounded joins, so it stays readable at 48 px) (pointed top and bottom, 120° turns), ten end
nodes and six vias, ice-cyan → cyan → indigo → pink, with two warm light flares, on an iPhone-style glass navy tile
(blue light behind the mark, soft sheen top left, cyan-violet wave at the bottom, gradient rim on the in-app and web
tiles). Original drawing; no text in the icon. Geometry and SVGs: `docs/brand/gen4.py`; Android vectors:
`docs/brand/android4.py`.

| Colour | Hex | Use |
|---|---|---|
| Glass navy | `#0A1540` (tile `#14307A` → `#0A1540` → `#2B1466`) | background |
| Ice cyan / cyan | `#5EEAFF` / `#22D3EE` | top of the tracks, dark-mode web accent |
| Indigo | `#818CF8` | middle of the gradient |
| Pink | `#E879F9` | bottom of the tracks |
| Blue light | `#2563EB` | glow behind the mark |
| Warm flare | `#FDBA74` / `#FFEDD5` | the two light flares |
| Silver-white | `#E5E7EB` | "SARA" in the wordmark |

Wordmark: "SARA" silver-white + "AI" cyan → violet → pink gradient, semibold, wide letter spacing.

## Assets
| Asset | Where |
|---|---|
| Adaptive icon foreground (tracks, glow strokes, nodes; scaled to 82% for the 66 dp safe zone) | `app/src/main/res/drawable/ic_launcher_foreground.xml` |
| Adaptive icon background (navy + radial light + 3 particles) | `app/src/main/res/drawable/ic_launcher_background.xml` |
| Themed (monochrome) icon, Android 13+ | `app/src/main/res/drawable/ic_launcher_monochrome.xml` |
| Launcher and round launcher (adaptive, every density from vectors) | `app/src/main/res/mipmap-anydpi-v26/ic_launcher*.xml`. The app needs Android 8 (minSdk 26), which always uses adaptive icons, so separate legacy PNGs would never be shown and are not shipped |
| Play Store icon 512 × 512 | `docs/brand/sara-ai-play-512.png` |
| Master icon SVG (full-bleed) and 1024 px tile | `docs/brand/sara-ai-icon.svg`, `docs/brand/sara-ai-icon-1024.png` |
| Web favicon / PWA icons (192, 512 maskable full-bleed) | `web/icon.svg`, `web/icon-192.png`, `web/icon-512.png` |
| In-app mark and animation (same geometry) | `app/src/main/java/com/familyhub/app/core/theme/SaraBrand.kt` |

Checked against circle, squircle and rounded-square masks and at 48 px.

## Welcome animation (Android)
Android 12+ shows its own static launch screen (the icon on navy, `values-v31/themes.xml`), then `SaraIntro` runs:

| Stage | First launch | Later launches (×0.52) | Haptic |
|---|---|---|---|
| 1. Navy fades in, 18 slow particles, ambient light | 0–0.45 s | 0–0.23 s | — |
| 2. Five tracks draw (middle first), end nodes and vias light as reached | 0.45–1.65 s | 0.23–0.86 s | long rising pulse (~0.36 s) at the start |
| 3. S complete: glow pulse, energy ring, warm flares pop | 1.65–2.25 s | 0.86–1.17 s | strong pulse (120 ms + tail) |
| 4. "SARA AI" rises in | 1.79–2.31 s | 0.93–1.20 s | light tick |
| 5. Tagline, then "Good morning, <first name>" (signed in) | 2.31–2.73 s | 1.20–1.42 s | — |
| 6. Hold, then fades over Home | 2.73–3.2 s (+0.45 s fade) | 1.42–1.67 s | — |

Tap to skip. Runs once per app start (`rememberSaveable` in `MainActivity`, not on navigation). With Android's
"Remove animations" on, the finished logo shows for 0.7 s with one pulse. In light mode the animation uses titanium white with the navy/blue S (the launcher icon and in-app tile stay the navy glass version); the Android 12+ launch screen follows the theme too.

## Haptics
`core/theme/Haptics.kt`: `welcomeActivation`, `welcomeReveal`, `welcomeWordmark` use `VibrationEffect.createWaveform`
with amplitudes on phones with amplitude control, and a single `createOneShot` of similar length otherwise. On Android 13+
they use touch usage attributes, so the phone's own vibration/haptics setting applies. Switches: App design → Haptic
feedback → "Vibrate on taps" (all haptics) and "Vibrate with the opening animation" (on by default).

## Web
`web/index.html` + `styles.css`: an SVG copy of the mark draws itself with CSS (`stroke-dashoffset`), nodes light, ring,
"SARA AI" and the tagline; about 3 s once per browser session, instant afterwards (`sessionStorage`) and with
`prefers-reduced-motion`. No animation library. Web accent colours follow the palette above.

## Not changed
Application id `com.familyhub.app`, signing key, Firebase project, Firestore paths, backup format, update file names.
