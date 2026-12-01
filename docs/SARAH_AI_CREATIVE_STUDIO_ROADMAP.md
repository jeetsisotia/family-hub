# SARAH AI Creative Studio — AI Themes, Images, Photo Editing and Multimodal Tools

**Status: proposed roadmap only; no working image generator is claimed.** 2026-12-02. A component of SARAH AI Studio and the existing Media Studio, not a separate duplicate navigation shell. Integrate only after PR #48 reconciliation and exact-head security/build tests. Preserve Kotlin/Compose, Firebase Spark, PWA UI, current data and `com.familyhub.app`.

## Confirmed user blueprint: AI Image Studio + AI Video Studio + AI Camera Pro

The user-supplied Visual Studio blueprint and final Codex master specification are integrated in [Visual Intelligence Blueprint Integration](SARAH_AI_VISUAL_INTELLIGENCE_BLUEPRINT_INTEGRATION.md). This confirms **all three modules**, **free-only/on-device first**, **AI Auto and Professional Manual camera modes**, existing Kotlin/Firebase app preservation, shared assistant and user-friendly prebuilt cards. Native CameraX/Camera2 hardware detection, post-capture enhancement, Media3 video timeline/export and exact-device testing are now specifically in scope. This complements the creative generation items below, which are gated on actual free licensed model feasibility. This is planning, not an implemented app feature.

## Product vision

Users can create visual themes for their *own* app, generate original images, edit their own pictures with natural-language instructions, try different outfits virtually, create avatar looks, produce posters and share or export user-approved results. A conversational assistant can also interpret permitted documents/photos, summarize meetings and create structured user-owned content. Match useful interaction patterns of leading AI assistants, **not** their branding, trained models, paid proprietary features or copyrighted assets.

## Core creative modules

| ID | Capability | Priority | User example | Honest implementation boundary |
| --- | --- | --- | --- | --- |
| CR01 | **AI Theme Builder for SARAH AI** | Must | "Design a glassy midnight-blue theme" | Generate *tokens* (colors, typography scale, corner radius, density, icons from approved set) with Android/PWA preview, dynamic dark/light/AMOLED, accessibility/contrast checks, restore defaults and rollback. No arbitrary code/CSS or unauthorized brand copying |
| CR02 | AI Wallpaper and Background Builder | Should | "Make a calm mountain gradient wallpaper" | Generative images only with independently confirmed allowed/free model; offline gradient/pattern presets otherwise |
| CR03 | AI Text-to-Image Creator | Should | "Generate an original fantasy forest" | Provider abstraction with actual image-generation capability and current free-tier entitlement checked per request; **text-only Gemini/Groq/OpenRouter routes are not image generation** |
| CR04 | AI Image-to-Image Editor | Should | "Change the background to a beach" | Masked editing through available authorized model or deterministic local tools; preserve original, preview and undo |
| CR05 | AI Virtual Outfit Try-On | Should | "Put this blue blazer on my photo" | User-uploaded photo + authorized garment reference; opt-in private image processing; output marked *visual approximation*, not physical fit/size guarantee |
| CR06 | Outfit Color and Fabric Changer | Should | "Make this shirt emerald green" | Segmentation/masks and local recoloring when possible; optional model for complex texture edits |
| CR07 | AI Hairstyle and Makeup Preview | Could | "Show shoulder-length hair" | Voluntary adult-owned portraits; never imply a medical/aesthetic prediction |
| CR08 | Background Remover/Replacement | Must | "Remove the room background" | Device-local segmentation where supported; optional transparent PNG export |
| CR09 | Object Removal and Repair | Should | "Remove the lamp behind me" | Selected mask plus local content-aware fill where supported or approved remote edit |
| CR10 | Photo Restoration | Should | "Reduce scratches on this old picture" | Non-destructive repair and detail enhancement; disclose inferred elements and avoid historical authenticity claims |
| CR11 | Image Upscale/Enhance | Should | "Make this blurry photo clearer" | Device constraints, before/after compare and original preservation; avoid implying recovered real detail |
| CR12 | Smart Lighting/Color Editor | Must | "Fix exposure and warm the colors" | Free, offline deterministic controls (exposure, white balance, crop, levels, curves, filters) with JSON edit stack |
| CR13 | Portrait Retouch and Privacy Blur | Should | "Blur bystanders and license plates" | Local face/object mask review; default avoid overprocessing, privacy-aware export |
| CR14 | Collage, Poster and Invitation Creator | Should | "Create a birthday poster from my photos" | Approved typography/layout components; locally render when possible, original work only |
| CR15 | Logo, Icon and Sticker Studio | Should | "Make a minimal leaf icon" | SVG-like approved primitive shapes and optional generative assets; export licensed originals |
| CR16 | AI Product Mockups | Could | "Put my logo on a t-shirt mockup" | Mockup visualization, not real product photo or purchase |
| CR17 | Style and Scene Variations | Should | "Try 4 different art styles" | Variants with consistent asset provenance and free-tier limits; show provider dependencies |
| CR18 | Character / Avatar Creator | Could | "Create a fantasy avatar of me" | User consent for portraits; no unauthorized likeness or identity claims |
| CR19 | Image Understanding + Visual Q&A | Must | "What is in this photo?" | Local OCR/object labels where possible; remote multimodal provider only with disclosed consent; uncertain results flagged |
| CR20 | Document/Whiteboard to Structured Notes | Should | "Turn this whiteboard into tasks" | Local OCR preview, user correction and review before creating tasks |
| CR21 | AI Screenshot/UI Critique | Should | "Improve this app screenshot" | Compare accessibility, hierarchy, spacing and responsiveness; edits must map into approved theme/layout tokens |
| CR22 | Image Caption, Alt Text and Translation | Must | "Write accessible alt text" | Editable captions with uncertainty, no invented identities |
| CR23 | Photo Search by Description | Should | "Find my sunset pictures" | On-device opt-in embeddings or tagged local index, account boundary |
| CR24 | GIF and Short Animation Builder | Could | "Animate my sticker waving" | Original frames with on-device assembly and explicit resource limits; no copyrighted music playback |
| CR25 | Local Video Trim, Captions and Storyboard | Should | "Turn these clips into a 30-second story" | Safe, maintained local media operations; do not promise cloud video generation or unmaintained FFmpeg dependencies |
| CR26 | AI Video Generation | Deferred | "Generate cinematic video" | Only if a currently available, licensed, no-cost provider/device model can be validated; otherwise disabled with truthful reason |
| CR27 | Voice-to-Image Prompt Builder | Should | "Describe the image I want by voice" | Local recording/STT when available, transcript confirmation before image request |
| CR28 | AI Image Prompt Enhancer | Should | "Make this prompt more detailed" | Pure text helper, can run with existing authorized free text LLM |
| CR29 | Creative Project Layers + History | Must | "Undo the last edit / compare versions" | Save local original, non-destructive masks/operation stack, explicit undo and export |
| CR30 | Asset Rights and Provenance Panel | Must | "Which uploaded photos did this use?" | Store source/consent, generated-vs-edited disclosure, model/provider identifiers where available, deletion/export |
| CR31 | Moodboard and Brand Kit Builder | Could | "Make a color palette for my small business" | User-owned references, fonts and original artwork with theme tokens and previews |
| CR32 | AI Voice/Narration Studio | Could | "Narrate my presentation" | Device speech synthesis or approved free voice backend, consent to voice data; no unauthorized voice cloning |

## Other assistant-like features to support responsibly

| ID | Tool | User goal | Boundary |
| --- | --- | --- | --- |
| MX01 | Conversational multimodal chat | Talk about photos, files, voice notes, screenshots and documents | Explicit attachment and provider disclosure, account isolation |
| MX02 | Deep research workspace | Research with web sources, citations, comparison and saved report | Only approved search/browser workflows; distinguish verified from estimated |
| MX03 | Multi-file analysis | Compare several PDFs, spreadsheets and notes | Prefer local computation and bounded file sizes; no hidden upload |
| MX04 | Real-time voice chat | Ask and respond hands-free | Foreground-first, consent, device/API limits |
| MX05 | Screen-aware helper | Explain the screen *explicitly shared* by user | No covert capture or inaccessible cross-origin control |
| MX06 | Live camera visual helper | Describe objects or guide a task from opted-in camera | Requires platform permissions; no always-on background capture |
| MX07 | Study/Quiz Tutor | Create guided explanations, quizzes and flashcards | Cite user materials; prevent hallucinated sources |
| MX08 | AI Code Helper for Studio | Explain formulas and manifests and produce previewable safe changes | No dynamic executable code installation |
| MX09 | Memory and personalization controls | Let user inspect/revoke context sources used for a response | Do not leak another member's context |
| MX10 | Multilingual translation and captions | Translate images, audio, notes and documents | On-device when possible; disclose remote processing |
| MX11 | Multi-step task agent | Plan, preview, approve and execute audited allowed actions | No unrestricted payment, bookings, secret access or CAPTCHA bypass |
| MX12 | Comparison / reasoning workbench | Compare options, hypotheses and scenarios | Explicit assumptions, user-controlled data and uncertainty |

## Prebuilt creative presets to show prominently

1. Change my outfit (casual / formal / traditional / sporty)
2. Change outfit color and style
3. Remove or replace photo background
4. Make passport-style ID background (warn that official acceptance rules vary; no identity falsification)
5. Restore old family photo
6. Enhance lighting and sharpen portrait
7. Make AI birthday invitation
8. Create Instagram-style poster from my photos (original designs)
9. Make custom SARAH AI theme (light / dark / AMOLED)
10. Generate wallpaper and lock-screen art
11. Create profile avatar
12. Make product catalog photo/mockup
13. Remove unwanted object
14. Create sticker/emoji pack (original art)
15. Convert picture to editable notes / extract text
16. Translate text inside my photo
17. Create a family photo collage
18. Build a visual moodboard / brand kit
19. Create a short GIF from original images
20. Make thumbnails, covers and presentation visuals

Show **Live Preview**, **Before / After**, **Save Copy**, **Undo**, **Export**, **Privacy**, **Provider/Cost** clearly in media UI. Keep the existing gallery/photo-studio work in draft PR #61, and do not duplicate it. Add a separate integration adapter only when eligible.

## Provider feasibility and cost policy

- Existing free-only AI route is *text-oriented*. Do not silently send images to a text endpoint or assume the consumer ChatGPT/Gemini apps grant a free API for embedded generation.
- For CR03–CR07, CR09–CR11, CR17–CR18 and CR26: assess permitted locally runnable diffusion/inpainting models, model licenses, device RAM/thermal/battery, package size and capability/quality before enabling. Optional external provider must have an explicit image-edit/generation API, current free quota, license, user-owned credentials, no surprise billing and user opt-in. If unavailable, mark unavailable rather than fabricating results.
- Use device-local, non-generative editing first: crop/rotate, color transforms, curves, blur, mosaic, masking, layout, compositing and export; user data remains local unless they accept remote transfer.
- Virtual try-on should preserve originals; cannot guarantee garment fitting, color or product availability. For any image of a person, obtain appropriate consent and do not create deceptive endorsements, intimate edits or impersonation.
- Retain transparent storage/cost indicators, output safety checks, limited retention, cancel/retry and privacy controls. Never use paid-only endpoints automatically or claim free if unknown.

## Engineering and validation gates

- Separate declarative **app theme JSON** from **media operation JSON** and provider-backed generation jobs. Both must have strict validation, size limits, explicit scopes, versioning and rollback.
- Theme changes cannot modify login/auth privacy cues, security warnings, emergency affordances, logo ownership, permissions or bypass contrast/reduced-motion/accessibility rules.
- Images: input validation, preview, user-created mask, opt-in processing, no remote upload by default, embedded metadata review on export, resource quotas, cancellable work and no hidden face indexing.
- Editor privacy: account/family switch immediately tears down editing jobs and clears private preview caches; no stale image displayed to another account.
- Cross-platform testing: native Android permission/session lifecycle, PWA browser/tab switch, 320px/390px/desktop layout, low memory, file export, corrupted inputs, offline behavior and no unauthorized service calls.
- Provider tests: signed-in key/lease validity, free-tier model allowlist, quota exhaustion, cancellation, failed generation and safe fallback to local tools; no provider/network call during synthetic tests.
- Integration remains **blocked** until PR #48 is reconciled and exact-head CI passes, and PR #61 local photo work is reviewed. Small reviewable feature commits, one combined test candidate, no merge/deploy/APK without explicit approval.

## Source context (concept inspiration only; API entitlement not implied)

- https://help.openai.com/en/articles/11084440-images-in-chatgpt — consumer image create/edit
- https://help.openai.com/en/articles/6825453-chatgpt-release-notes — visual templates and sketch-to-image
- https://support.google.com/gemini/answer/14286560 — consumer image create/edit
