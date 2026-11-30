# SARA AI brand

**SARA AI** — Smart Assistant for Real-life Activities · *Your Life. One Intelligence.*

## Logo
A capital **S** built from three parallel circuit-board tracks (orthogonal runs with 45° turns), six end nodes and two
vias, in electric cyan → blue → violet on midnight navy, with a soft blue-violet light behind it. Original design.
No text inside the icon. Geometry: `docs/brand/gen.py` (108-unit icon box; centre line of the S offset by ±4.6 for the
tracks); Android vectors: `docs/brand/android.py`.

| Colour | Hex | Use |
|---|---|---|
| Midnight navy | `#070B1A` (gradient `#0A1024` → `#05070F`) | background, launch screen |
| Electric cyan | `#22D3EE` | start of the track gradient, dark-mode web accent |
| Blue | `#3B82F6` | middle of the gradient, glow |
| Violet | `#7C3AED` | glow, light-mode web accent 2 |
| Purple | `#A855F7` | end of the gradient |
| Silver-white | `#E5E7EB` | "SARA" in the wordmark |

Wordmark: "SARA" silver-white + "AI" cyan → blue → purple gradient, semibold, wide letter spacing.

## Assets
| Asset | Where |
|---|---|
| Adaptive icon foreground (tracks, glow strokes, nodes; scaled to 82% for the 66 dp safe zone) | `app/src/main/res/drawable/ic_launcher_foreground.xml` |
| Adaptive icon background (navy + radial light + 3 particles) | `app/src/main/res/drawable/ic_launcher_background.xml` |
| Themed (monochrome) icon, Android 13+ | `app/src/main/res/drawable/ic_launcher_monochrome.xml` |
| Launcher and round launcher (adaptive, all densities from vectors) | `app/src/main/res/mipmap-anydpi-v26/ic_launcher*.xml` (minSdk 26, so no legacy PNGs are needed) |
| Play Store icon 512 × 512 | `docs/brand/sara-ai-play-512.png` |
| Master icon SVG | `docs/brand/sara-ai-icon.svg` |
| Web favicon / PWA icons (192, 512 maskable full-bleed) | `web/icon.svg`, `web/icon-192.png`, `web/icon-512.png` |
| In-app mark and animation (same geometry) | `app/src/main/java/com/familyhub/app/core/theme/SaraBrand.kt` |

Checked against circle, squircle and rounded-square masks and at 48 px.

## Welcome animation (Android)
Android 12+ shows its own static launch screen (the icon on navy, `values-v31/themes.xml`), then `SaraIntro` runs:

| Stage | First launch | Later launches (×0.52) | Haptic |
|---|---|---|---|
| 1. Navy fades in, 14 slow particles, ambient light | 0–0.45 s | 0–0.23 s | — |
| 2. Tracks draw (middle first), nodes and vias light as reached | 0.45–1.65 s | 0.23–0.86 s | long rising pulse (~0.36 s) at the start |
| 3. S complete: glow pulse + energy ring | 1.65–2.25 s | 0.86–1.17 s | strong pulse (120 ms + tail) |
| 4. "SARA AI" rises in | 1.79–2.31 s | 0.93–1.20 s | light tick |
| 5. Tagline fades in | 2.31–2.73 s | 1.20–1.42 s | — |
| 6. Hold, then fades over Home | 2.73–3.2 s (+0.45 s fade) | 1.42–1.67 s | — |

Tap to skip. Runs once per app start (`rememberSaveable` in `MainActivity`, not on navigation). With Android's
"Remove animations" on, the finished logo shows for 0.7 s with one pulse. The animation screen is always navy (brand), in
light and dark mode.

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
