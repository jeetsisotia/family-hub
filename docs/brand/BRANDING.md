# SARAHH AI brand

**SARAHH AI** — Smart Assistant for Real-life Activities · *Your Life. One Intelligence.*

## Logo — one master
The approved logo is the owner's reference artwork (30 Nov 2026): a glass, rounded-square tile with a hexagonal
circuit **S** of six parallel tracks, arm ends closed by diagonal cuts, nodes and vias, ice-cyan → blue → violet →
pink, two warm flares, a soft upper-left reflection, a lower glass wave and a cyan-to-purple lit rim
(`docs/brand/sara-ai-reference.jpg`).

**Every icon is cut from that one image** by `docs/brand/make_assets.py`, so the S has the same proportions
everywhere (no separately redrawn versions):

| Use | Asset | How it is made from the master |
|---|---|---|
| Master tile 768 px (and the 1024 px cut used for everything) | `docs/brand/sara-ai-icon-768.png` | tile from the reference, transparent outside the rounded corners |
| In-app logo (sign-in, Settings, welcome end frame) | `app/src/main/res/drawable-nodpi/sara_logo.png` | master tile, 512 px |
| Android adaptive icon (round and normal) | `drawable-nodpi/sara_icon_adaptive.png` via `drawable/ic_launcher_background.xml` | the glass inside the rim, with the S scaled into the 66 dp safe zone and the glass blended out to the edges (the launcher's mask is the tile shape); minSdk 26, so every phone uses this adaptive icon |
| Android themed icon (13+) | `drawable-nodpi/sara_icon_mono.png` via `ic_launcher_monochrome.xml` | the circuit lines of the same S |
| Play Store 512 | `docs/brand/sara-ai-play-512.png` | the adaptive image's visible area |
| Web favicon 48, PWA 192/512 "any", desktop install, sign-in, sidebar | `web/favicon-48.png`, `web/icon-192.png`, `web/icon-512.png`, `web/apple-touch-icon.png` | master tile |
| PWA maskable | `web/icon-maskable-512.png` | like Android, S inside the 80% safe circle |

Checked as rendered PNGs against the reference at 48, 108, 192, 512 and 768/1024 px and in circle, squircle and
rounded-square masks.

Colours: navy `#0A1540`, ice cyan `#5EEAFF`, cyan `#22D3EE`, blue `#3B82F6`, violet `#8B5CF6`, pink `#E879F9`,
warm flare `#FDBA74`, silver-white `#E5E7EB`. Wordmark: "SARAH" silver-white (navy in light mode) + "AI" cyan →
violet → pink, semibold, wide letter spacing.

## Welcome animation (Android)
Android 12+ shows its own static launch screen (the icon on navy, `values-v31/themes.xml`), then `SaraIntro` runs:

| Stage | First launch | Later launches (×0.52) | Haptic |
|---|---|---|---|
| 1. Navy fades in, 18 slow particles, ambient light | 0–0.45 s | 0–0.23 s | — |
| 2. The S's six tracks (traced from the master, `docs/brand/sara-ai-trace.json`, in its own pixel space) draw where the artwork's tracks are, middle first; nodes, vias and the arm cuts light as reached | 0.45–1.65 s | 0.23–0.86 s | long rising pulse (~0.36 s) at the start |
| 3. S complete: glow pulse, energy ring, warm flares, and the master artwork (glass tile) fades in over the drawing, so the last frame is the approved logo itself | 1.65–2.25 s | 0.86–1.17 s | strong pulse (120 ms + tail) |
| 4. "SARAHH AI" rises in | 1.79–2.31 s | 0.93–1.20 s | light tick |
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
"SARAHH AI" and the tagline; about 3 s once per browser session, instant afterwards (`sessionStorage`) and with
`prefers-reduced-motion`. No animation library. Web accent colours follow the palette above.

## Not changed
Application id `com.familyhub.app`, signing key, Firebase project, Firestore paths, backup format, update file names.
