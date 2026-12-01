# SARAH AI Visual Intelligence Suite — Confirmed Blueprint Integration

**Status: planned, not yet implemented. Updated 2026-12-02.** This document incorporates the two user-provided source documents **"SARAH AI – AI Visual Studio Blueprint"** and **"SARAH AI Visual Studio – Final blueprint and Codex master prompt"** into the protected SARAH AI roadmap. These files specify the same three modules, with the second explicitly confirming scope, free-only processing, and camera modes. Do not execute the attached master prompt's reference to `main` as a deployment instruction: development stays on protected feature branches, with no merge or publication without explicit user approval.

## User-confirmed scope — mandatory

| Constraint | Requirement |
| --- | --- |
| Module 1 | **AI Image Studio**: image import, standard editing, prompt-controlled edits where supported, restore/enhance, original preservation, history, export |
| Module 2 | **AI Video Studio**: native timeline, import, trim/split/join, overlays/captions, color/effects, audio controls, export/cancel; advanced optional generative processing |
| Module 3 | **AI Camera Pro**: native camera, live lightweight scene intelligence, **AI Auto + Professional Manual**, optional AI Pro guided setting, photo/video capture, automatic post-capture enhancement |
| Platform | Existing SARAH AI Android app, Kotlin/Compose, Firebase and supporting installed PWA; reuse established components rather than starting a replacement |
| Identity | Retain `com.familyhub.app`, signing, current Firebase project, user data, Room/backup formats and existing UI/navigation |
| Cost | **Free-only**; on-device first, no paid API/billing, cloud processing not mandatory; explain unavailable advanced generative operations rather than simulating results |
| Integration | Same existing SARAH AI assistant, gallery/picker, account/credential isolation, provider routing, with **My Apps** entry/shortcuts inside SARAH AI; neither external APK nor separate user app |
| Testing | Real working features, CI and physical-device camera review; no placeholder success states, no unverified camera quality or fake 4K claims |

## Difference from previously drafted Creative Studio

Existing `SARAH_AI_CREATIVE_STUDIO_ROADMAP.md` planned generative image/photo/video and themes. The uploaded source adds **native computational camera as a flagship, with specific capture controls, hardware capability detection and quality pipeline**; a concrete Media3-first **video timeline and export**; and step-by-step Android implementation and device tests. These additions should be a single **Visual Studio** family nested under the existing Studio shell, not duplicate independent media apps or chat bots.

## V1 — AI Image Studio (must deliver real offline functions)

- Reuse current photo picker and gallery where supported; JPEG/PNG/WebP import; EXIF orientation; bounded decode/preview; original preserved.
- Crop, rotate, straighten/perspective where feasible, brightness/exposure/contrast, highlights/shadows, saturation, tint, temperature, sharpness, blur, vignette, resize and simple noise reduction. Non-destructive history, comparison slider, preview and separate export.
- Local on-device detection/segmentation when licensed models actually support it. Background removal/replacement, portrait effects, object removal and restoration only when the required supported operation is present and quality is tested.
- Conversational edit parser maps requests to allowed deterministic operations (e.g., "brighten image") or honestly reports unavailable generative capability. Outfit replacement and hairstyle transformations remain behind verified-model gates.
- Gallery export with supported format/quality and safe metadata choices; never overwrite original without approval.
- On account switch cancel jobs, revoke scoped URI access, clear user-specific previews and never leak media.

## V2 — AI Camera Pro (flagship; device capability-specific)

- Use **CameraX** for lifecycle, preview, capture and video; Camera2 interop for controls; extensions for OEM HDR/Night/Bokeh only on supported hardware. No claim of universal lens or manual feature availability.
- Capture UX: uncluttered top Flash/HDR/AI controls, viewfinder with focus/exposure indicators, bottom gallery/shutter/photo-video switch. Modes: **AI Auto**, **AI Pro** guided mode when supportable, **Manual**. Lens selector, zoom, aspect ratio, timer and grid.
- Scene optimization: analyze selected preview frames with lightweight local scene labels (portrait, night, food, landscape, action, backlight). Let camera hardware handle 3A controls; avoid fighting auto-exposure/focus and avoid preview lag/oscillation, heat and battery drain.
- Manual tools only if hardware supports ISO, shutter, focus distance, white balance, RAW/DNG, HDR. Histogram/focus-peaking/grid/overexposure overlays may be phased after camera foundation.
- After capture: optional automatically applied quality pipeline with original kept intact—orientation, exposure/highlights/shadows, white balance, denoise, natural local contrast, sharpen and licensed upscaling only when appropriate. Disable or adjust if output becomes worse; do not modify facial identity/body proportions in standard photo enhancement.
- Optional multi-frame HDR/noise merging when supported and verified; motion/alignment check and standard capture fallback. Video camera: available autofocus/exposure/white balance/stabilization/HDR and permitted audio, with post-recording editor handoff.
- Distinguish **native sensor resolution**, **computational HDR**, **AI enhanced**, **upscaled**, **RAW original**. Never represent upscaled 4K or software bokeh as native sensor/optical detail.
- Physical tests across camera capabilities and Android versions are mandatory; emulator cannot establish actual camera quality.

## V3 — AI Video Studio (free/local native editor first)

- Import with existing media picker, inspect duration/resolution/frame rate, thumbnails, stream/temporary files rather than loading large videos into RAM.
- Implement playback timeline; trim, split, join and reorder; overlays and approved title/caption elements; audio mute/volume; crop/rotate/reframe, supported speed and color adjustments; preview and cancellable export with progress.
- Prefer **Android Media3 Transformer** for maintained edit/export pipeline; hardware-supported H.264/H.265, 720p/1080p and 4K only where source and encoder permit. Audit other dependencies and license before use; don't assume FFmpeg distribution suitability.
- Deferred advanced: stabilization, optical flow/frame interpolation, multi-frame denoise, segmentation-based video background removal, generative video, hallucinated photo-to-video; only after actual licensed free model and device feasibility.
- Audio denoise/caption tools only if locally available; allow user review of inaccurate transcripts. Temp cleanup, pause/cancel/foreground services as OS allows, source preservation.

## Prebuilt suggestion library — Visual Studio home

Each suggestion should open **inside SARAH AI** with one clear flow: **Pick/Record → Choose preview or prompt → Apply (only if supported) → Compare/Undo → Save Copy**. Label capability honestly per device and offline/provider status.

| Card | Scope | Priority |
| --- | --- | --- |
| Make My Photo Better | Automatic safe exposure/color/contrast tweak, original preserved | Must |
| Take a Great Photo | Camera Pro AI Auto with standard capture fallback | Must |
| Camera Manual Controls | Guided ISO/shutter/focus on supported devices | Must |
| Make a Portrait | Supported portrait mode or local blur with clear label | Must |
| Scan Document | Crop, dewarp when available, clarity/OCR candidate | Should |
| Crop + Rotate | Fast offline editor | Must |
| Remove Background | Local segmentation if model available | Should |
| Blur Private Details | Manual selection or supported recognition | Must |
| Remove Object | User mask plus actual inpainting where available | Should |
| Change My Outfit | Prompt + reference photo + consent; unavailable without supported free model | Should, gated |
| Try Hairstyle | Portrait editing model with consent and honest visualization label | Could, gated |
| Old Photo Repair | Scratches, denoise and optional licensed restoration | Should |
| Best Shot Picker | Rank a burst of user-selected frames by blur/exposure; user picks | Should |
| Group Photo Fix | Composite better expressions only with consent, otherwise unavailable | Could |
| Remove Reflections | Supported inpainting/reflection removal with before-after | Could |
| Night Photo Improve | Realistic denoise/exposure within source detail | Should |
| Cinematic Color | Controlled color grade without fake generative claims | Should |
| Make a Short Reel | Trim/join/caption user-selected clips | Must |
| Vertical Video | Reframe landscape to vertical, preview crop | Must |
| Clean Video Audio | Supported local denoise with playback comparison | Should |
| Add Captions | Editable local/manual captions; opt-in speech tool | Should |
| Video Best Frame | Save selected full-resolution video frame | Should |
| Photo-to-Video | Simple pan/zoom slideshow first; AI motion generation separately gated | Could |
| Design My App Theme | Token-only theme builder from existing roadmap | Must |
| Generate Original Art | Only with verified free licensed image provider/device model | Could, gated |

## Additional self-proposed differentiators (beyond uploaded blueprints)

| ID | Feature | Why it adds value | Priority |
| --- | --- | --- | --- |
| VI01 | Capture-to-Creation Hand-off | Shutter → edit → poster or family scrapbook without external apps | Must |
| VI02 | Photo Privacy Export Guard | Before share, review location EXIF, faces/plate blur and file access scope | Must |
| VI03 | Low-Spec Device Mode | Auto-reduce preview/model load; show offline hardware capability matrix | Must |
| VI04 | Video Export Recovery | Resume/retry eligible exports with safe temp files; avoid duplicate final media | Must |
| VI05 | Smart Storage Cleaner | User-reviewed cleanup of cached intermediate edits with no original deletion | Must |
| VI06 | Side-by-Side Edit Recipes | One-tap natural/vivid/night/portrait edits as editable non-destructive recipes | Should |
| VI07 | Camera Composition Coach | Optional leveling, horizon, rule-of-thirds and subject-position guidance | Should |
| VI08 | Document-to-Expense Receipt | From local scanned receipt, user-reviewed fields into existing finance record | Should |
| VI09 | Product-to-Catalog Pack | Create several consistently framed product images from user-owned originals | Should |
| VI10 | Event Memories Generator | Select photos/videos to create an offline family story with captions and approvals | Should |
| VI11 | Batch Photo Workflow | Apply approved same edit to selected images with per-image preview | Should |
| VI12 | Print/Export Presets | Social, A4, profile, print sizes using real pixel dimensions and aspect ratios | Should |
| VI13 | Photo Quality Inspector | Blur/exposure/noise warnings with reason and manual correction suggestions | Should |
| VI14 | Creation Project Templates | Save a set of non-destructive edits and reuse it, without exposing private images | Should |
| VI15 | Shared Family Visual Albums | Share only explicitly selected generated files, with ownership and revocation | Should, privacy gated |
| VI16 | Timestamped Consent Notes | Record who allowed a person's portrait in collaborative edits, with revocation where feasible | Should |
| VI17 | Accessibility Photo Narrator | Locally generate or allow editable audio/alt-text descriptions | Should |
| VI18 | Multi-Camera Comparison | Compare capture settings and outputs of available cameras without claiming universal lens access | Could |
| VI19 | Video Chapter & Highlight Finder | Mark user-reviewed interesting segments using local scene and audio cues | Could |
| VI20 | Device Model Manager | Explain download sizes, licenses, device/RAM requirements and offline availability; explicit opt-in | Must for any optional model |

## Free-only feasibility and honesty

- Local deterministic image edits and supported CameraX capture are the first deliverable; usable video trimming and local exports second; **AI outfit swap, advanced generative photo/video, image-to-video and universal "DSLR" quality are not guaranteed** on arbitrary phone hardware.
- On-device model libraries and licenses must be checked at integration time, not assumed free/permitted. No paid cloud, forced API account, credential embedding or background model download over mobile data.
- Reuse the existing assistant; user prompts must be translated into audited operations, not executed as unrestricted shell/code.
- Photos/video are stored locally by default, not as bytes in Firestore. Do not copy media to Firebase or remote AI without explicit consent and a legal/free model, otherwise show an honest unavailable state.
- Theme Builder and mini-app runtime remain part of Studio, while media creation is saved as **Creative Projects** inside Studio and optionally pinned to **My Apps**. This does not turn a photo into an executable app.
- All transformations must preserve original data and support cancellation, undo/versioning and export with ownership restrictions.

## Engineering plan and validation

1. **Gate closed:** PR #48 currently needs conflict reconciliation and exact-head Android/PWA/Firestore/security checks; review PR #61 photo work before porting anything. Do not merge/publish.
2. **Audit and reuse:** photo picker, media attachments, existing navigation/AI providers, auth/storage, Android minimum SDK and installed PWA behavior. Verify actual versions/dependencies in source; uploaded document assertions are prior snapshots, not live verification.
3. **Build shared media project model**: scoped URI permission, local storage, temp jobs, versioned edit stack, cancel/cleanup, export.
4. **Deliver Image Studio basic local edits** behind disabled-by-default flags with unit, memory and export tests.
5. **Deliver Camera Pro** behind device capability gating, CameraX capture, Auto/Manual controls, optional lightweight scene/classifier and safe enhancement. Hardware validation on actual phone required.
6. **Deliver Video Studio timeline** with native edit/export, cancellation and low-memory tests.
7. **Add opt-in smart models and prompt helpers** only after model/runtime/license tests; no fake completion.
8. **Unify user flow in Studio/My Apps**, add prebuilt cards, contextual Ask SARAH actions and existing app design.
9. **Exact-head verification** on protected integration branch: Android compile/lint/debug APK (standard/SMS if relevant), unit tests, Firestore rules, browser/PWA responsive+account switching, CodeQL, real device camera quality, battery/storage/permission/privacy tests.
10. **Owner review** before merge to main, release signing, publishing APK, production Firebase changes or enabling expensive/high-risk integrations.

### Definition of done

The three modules must have working core operations, accurate capabilities and limitations, preserved account isolation/app identity/data, reproducible build/test logs and real-device evidence before calling them complete. Visual generated output is not proof that a feature is actually implemented.
