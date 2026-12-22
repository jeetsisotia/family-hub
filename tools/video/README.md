# W43 local semantic matte generation
The in-browser **Generate subject cutout** tool is a seeded color/contrast method. It is not a semantic model. For actual neural-network segmentation, generate alpha mattes offline using a locally installed, trusted ONNX segmentation model and import the resulting JSON in Video Studio.

Install NumPy and ONNX Runtime in your own Python environment; install FFmpeg and FFprobe separately. Supply a local model (not bundled), and consult its model card for input normalization, output tensor name, and class IDs.

```sh
python tools/video/semantic-matte.py input.mp4 person-segmentation.onnx subject.json --classes 1 --frames 24
```

The example assumes an NCHW float32 RGB input and a foreground class ID of 1. The output must be NCHW logits (default) or probabilities (`--probabilities`). Use `--normalization unit` for RGB in [0,1], `signed` for [-1,1], or default ImageNet normalization. For multi-class logits, use the actual model's semantic class IDs (for example, `--classes 1,3` only if those IDs are appropriate). Binary models use class 1. There is no network download or upload in the helper. Use only models from trusted sources.

Select the corresponding original video clip in the editor, import **AI matte JSON** under Subject cutout & mask refinement, choose a replacement background if desired, and review the sampled mask. Times are original source seconds, not project timeline seconds. The format supports up to 32 alpha grids at 64×64 or smaller; interpolation and manual brush edits can improve results, but this is not per-frame high-resolution segmentation. The exported video remains opaque.

Tests: `python tools/video/test_semantic_matte.py` (synthetic logits and a mock model session). Full ONNX inference requires a real compatible model and runtime.

## W44 larger mattes and in-browser inference

For a larger ONNX-generated matte, specify `--matte-edge 128 --frames 16`. This emits v2 JSON, with up to 128 cells on the longest edge and 16 sampled frames (not full source resolution or per-frame masks). The editor's linear, nearest, and motion-aligned interpolation options are non-destructive. Motion alignment estimates centroid translation; it is not optical flow. Large matte projects remain subject to the draft file size limit.

The editor also supports **local neural segmentation**, a small data-only convolution network format that runs in the browser without loading model code or sending media over the network. A compatible trained model is required; no trained general-purpose segmentation model is bundled. Format:

```json
{"schema":"sarah-matte-network-v1","layers":[{"channels":1,"kernel":1,"weights":[10,-10,0],"bias":[0]}]}
```

This example is a **synthetic red-versus-green test classifier**, not a person or object recognition model. To use your own trained network, export 1–4 sequential convolution layers (1×1 or 3×3, zero padding, stride 1, 1–8 output channels), RGB input scaled to [0,1], ReLU after intermediate layers, one final output logit channel. Flatten weights in output/input/kernel-y/kernel-x order. Bias and weight values must be finite and between -32 and 32. The editor applies sigmoid to the output logit. WebGPU compute is optional and falls back to CPU; rendered mattes use the existing WebGL/Canvas compositor. Models are not saved in draft files, only the generated alpha frames.

Object repair uses local surrounding-pixel diffusion in a small output-space grid. It preserves unmasked content and is appropriate for small objects against fairly uniform backgrounds. It is not generative inpainting, and complex texture, large holes, and temporally consistent detail reconstruction require a specialized model.

## W45 video restoration and pretrained super-resolution

The editor's optical block-flow tracker checks forward and reverse patch motion, stopping at a lost feature or detected shot cut. It is sparse, sampled motion estimation, not dense per-frame optical flow.

For static-camera temporal repair, first make a subject matte (or use Auto remove seeded foreground), disable replacement backgrounds, then build a temporal clean plate. Pixels visible outside the matte during sampled frames are aggregated into a local PNG. Inconsistent or unseen pixels are transparent and receive spatial fill instead. Save the PNG: drafts hold only a source reference, so it is required for relinking. For moving-camera shots use a manually aligned reference or spatial repair; this is not learned temporal inpainting.

Noise reduction, sharpening and an explicit up-to-2× interpolation option are available in the editor; the standard export remains capped at 1280 px, and the first clip sets the project canvas size. These spatial operations are not AI super-resolution.

For actual pretrained-model super-resolution, install the local Python requirements described above and provide a trusted compatible ONNX model. The helper accepts NCHW float32 RGB input and a single RGB output at 2× or 4×. Check your model's scale, input normalization, output range and dimensions before use.

```sh
python tools/video/super-resolution.py input.mp4 super-resolution.onnx enhanced.mp4 --scale 2 --input-edge 480 --fps 24
```

This processes local frames and writes H.264/AAC MP4 for import into the editor. It samples a constant frame rate (1–30 fps), accepts clips up to 60 seconds, and caps model output at 1920 pixels. It does not download weights, upload data, preserve variable-frame-rate timing, or promise temporal consistency of independently enhanced frames. Use `--normalization signed` or `byte`, and `--output-range signed` or `byte` if required by the model. Larger general-purpose pretrained segmentation models continue to use the local semantic-matte helper, while compatible compact models run in-browser. No pretrained weights or inference runtime are bundled.

## W46 frame interpolation, slow motion and restoration

The browser editor now has directional motion blur (manual angle or following an existing sampled tracking path), adjustable horizontal rolling-shutter row shear with compensating zoom, and independently tunable edge-aware luma/chroma noise reduction. The same geometry is applied to cutout mattes and clean plates. These are spatial approximations, not full camera-sensor reconstruction. Pixel-heavy preview is bounded at 480 px while edited export retains its selected output size. Tone and restoration share a single canvas readback per base frame.

To create actual in-between frames before editing, use a trusted pretrained ONNX midpoint model. This local helper accepts **two matching float32 NCHW RGB inputs and one output of identical dimensions**; check the model's architecture, tensor ordering and normalization. It creates 2× or 4× in-between frames (4× recursively infers quarter and three-quarter frames). A conservative scene-cut guard holds the previous frame rather than interpolating through a hard cut. Real model weights/runtime are not bundled.

```sh
python tools/video/frame-interpolation.py input.mp4 smooth.mp4 --model midpoint.onnx --factor 4 --slow 2 --fps 24
```

This creates a 2× slow-motion video at 48 fps. Without a model, use genuine conventional FFmpeg motion-compensated interpolation:

```sh
python tools/video/frame-interpolation.py input.mp4 smooth.mp4 --motion-compensated --factor 2 --slow 2 --fps 24 --denoise
```

`--denoise` optionally applies FFmpeg's spatial/temporal HQDN3D filter before interpolation. Input is sampled at 8–30 fps, input duration is at most 30 seconds, output duration at most 60 seconds, processing edge ≤960 px. Pitch-preserving audio stretching uses FFmpeg atempo, and output is CFR H.264/AAC MP4. Import the processed result at **normal speed** to avoid slowing it twice. Edited browser recording is still capped at 30 fps, so export the processed source directly if a higher cadence is essential. The model workflow has mock-model tests and synthetic FFmpeg pipeline tests; actual model quality depends on the supplied compatible weights. No remote model downloads or uploads occur.

## W47 cinematic color and HDR input conversion

The editor supports four SDR cinematic looks, manual RGB gain/offset, local statistical auto correction, and matching a sampled source frame to a reference shot. Reference statistics exist only in the current session; the computed correction is saved in the draft. Color monitoring samples the final composed SDR preview with luma waveform, RGB parade, vectorscope and histogram. Scopes are not calibrated instruments and are unavailable for the older advanced-grade worker preview.

Import a standard red-fastest 3D `.cube` file (2–33 cells per edge, optional TITLE/DOMAIN_MIN/DOMAIN_MAX, SDR output values 0–1); 1D and combined cubes are rejected. LUTs are stored as bounded 16-bit quantized data in draft JSON, not executable files or remote resources. Export Color Look LUT bakes W47 RGB correction, look, LUT and mix into a 17³ cube; it does not encode W46 restoration, older grading controls, masks, or other edits. Multiple large LUTs may exceed the existing 1 MiB draft budget. The preview resolution is reduced while W47 grading is active; edited export retains its chosen resolution.

The browser Canvas/MediaRecorder pipeline remains SDR, so do not assume it preserves native HDR. For explicitly tagged Rec.2020 PQ (SMPTE ST 2084) or HLG (ARIB STD-B67) sources, use local FFmpeg HDR-to-SDR conversion and import the resulting file:

```sh
python tools/video/hdr-to-sdr.py hdr.mp4 sdr.mp4 --peak-nits 1000 --operator hable --edge 1280
```

Use mastering information for the estimated peak where available. Tone mapping supports hable, mobius, and reinhard, requires FFmpeg with zscale and tonemap, rejects missing or unsupported color metadata, and outputs limited-range Rec.709 H.264/AAC video. The HLG conversion is an approximate SDR rendering, not a mastering-grade calibrated HDR transform. No upload, model or remote service is needed. Synthetic tagged PQ/HLG tests verify FFmpeg conversion and output tags/audio; real HDR footage and displays require further quality testing.

## W48 selective grading and film finish

Under the effects inspector, enable HSL secondary grading and select a circular hue range, saturation/lightness bounds and soft edges (or invert the range). Adjust hue, saturation and lightness independently; the optional grayscale mask inspector shows the applied selection on the uncorrected W48 input and never appears in export. RGB curves use five fixed input nodes per master/red/green/blue channel; adjust the output with sliders or drag on the curve. Shadows, midtones and highlights each have a hue/tint wheel and brightness adjustment. Warm-hue correction is an adjustable color-range heuristic, not face detection or a guarantee of correct skin color across lighting/skin tones.

W48 processes SDR input after W47 and restoration. Chroma key runs before W48 grading so selective color shifts cannot accidentally change key transparency. Grain and vignette run on the composed base before overlays and captions; grain is seeded by source frame time and avoids pure black/white. Selection masks are sampled at a bounded resolution for inspection only. Preview is capped at 480 px when W48 is enabled; export retains its selected size. W48 settings save in draft versions 36/37 (older drafts are still supported). W48 cannot be combined with the older advanced-grade worker, and W47's LUT export does not bake these secondary or spatial finishing effects. Use the normal edited-video export to retain W48 effects.

## W49 layered color grading

The **Color grading layers** inspector adds up to four ordered, non-destructive layers to each clip. Each layer has independent RGB gain/offset, exposure, saturation, blend amount, enable/disable, HSL hue/saturation selection and optional feathered elliptical region. You can reorder, delete or bypass layers. After analyzing a source region with the existing tracking controls, choose **Use analyzed tracking** on a layer. The layer owns its source-time tracking points, so it does not require or modify an overlay or object mask. Static region sizes are measured in output-frame coordinates; tracked centers map through crop, stabilization and rolling correction. Recheck the mask when crop or tracking changes.

Save mix, exposure and saturation at the playhead to animate them (up to 32 keys per layer, linear interpolation, held endpoints); keyframes override the static controls. Selecting a key loads its values and seeks when the key lies in the trim range. Removing all keys retains the interpolated values at the current playhead. Trims and speed edits retain source-relative timing. The split preview compares the composed base before and after W49 only; it never changes export. W48 grain/vignette, overlays and captions run afterward.

Capture a graded reference, then select another shot and match it in a new layer. Matching uses bounded per-channel frame statistics, not scene semantics, and preserves existing grades; inspect the result under different lighting. Reference statistics are session-only, while the generated correction is persisted. The WebGL renderer applies the stack in one fullscreen pass using the same formula and per-layer byte rounding as the CPU fallback. It is opportunistic, with CPU fallback for unsupported shaders, texture sizes, or context errors; prefer CPU if needed. Actual performance and GPU/CPU rounding parity depend on the browser/device. Draft versions 38/39 store these layers; older drafts remain supported. W49 is SDR, not native HDR, and W47 LUT export does not include W49.

## W50 automatic cinematic grading and portable presets

Open **Automatic cinematic grading** to analyze the current source frame or sample the selected clip on-device. The bounded decoder uses up to 240 small frames and the same cancellation and time limits as Auto Edit. The analysis is statistical computer vision, not a pretrained AI model. The exposure heuristic uses a median luminance target with a maximum-channel percentile headroom constraint; gains are bounded and neutral-color evidence controls white balance strength. A coarse RGB histogram detects persistent scene changes (up to 24 correction regions); the correction is held within each region to avoid frame-by-frame flicker. Sparse samples may miss brief cuts, and ambiguous lighting can produce incorrect white balance. Review the scene list and split preview.

Exposure, white balance, mix and built-in natural/warm/cool/muted/monochrome looks can be adjusted without resampling. The estimates use decoded source pixels; they affect the composed SDR base after W47/W48, before the manual W49 layers and before film finish. If earlier corrections or background replacement significantly change source colors, reduce the strength or disable individual corrections. This is not a calibrated scene-linear/HDR transform; exposure operates on display-referred RGB, and the percentile limit reduces but does not guarantee avoidance of clipping. HDR sources still require the external conversion documented in W47. Draft versions 40/41 persist the computed scene correction, with older drafts supported. Source-relative region times survive trims/speed edits; reanalyze if the trim is extended outside the sampled span.

Export the selected W49 layer as a small JSON preset, or import a preset as a new layer. Presets save the evaluated mix/exposure/saturation at the current playhead, gain/offset and static mask settings; tracking and keyframe times are excluded. Imported presets are validated, non-executable and local only. The render pipeline combines the adaptive pass and up to four manual layers in one WebGL draw on capable devices. Older uniform limits fall back to CPU when necessary. Same-size frame textures are updated rather than reallocated, and neutral-saturation unmasked CPU layers use lookup tables. Device-level speedups and GPU parity require browser acceptance testing.

## W51 advanced local export and queue

Choose **Edited export** resolution (compact, balanced, standard, Full HD or 4K) and open **Advanced export & queue** for output mode, explicit MP4/WebM, 30/60 FPS target, video bitrate (0 for automatic), audio bitrate and encoder capability policy. With all default settings an untouched clip is still copied byte-for-byte, including metadata; selecting explicit encoding or any changed output setting forces an edited export. Explicit MP4/WebM must be supported by MediaRecorder and is checked against the recorded container rather than silently substituted.

Higher resolution is source-capped, with a longest edge of 3840 px and total 3840×2160 pixel budget; square/nonstandard aspect ratios may be smaller. Existing pixel effects and dissolves retain the 1280 px safety cap. Advanced worker grading and unsupported speed/tone edits remain gated as before. 60 FPS is a real-time canvas capture target, not generated interpolation or a verified constant-frame-rate file; a reported track rate below 59 FPS or a render cadence below 50 frames/sec rejects the export. Device encoding cadence may differ. Bitrates are targets, not guaranteed sizes. The existing 1–60 s duration and 100 MiB encoded buffer remain; estimated over-budget encodes are rejected before recording. Choose shorter exports or lower bitrate on memory-constrained/mobile devices.

MediaRecorder selects its own encoder, potentially using hardware when available. **Check encoder capability** queries MediaCapabilities for the candidate codec and selected dimensions/rate/bitrate. The optional **Require power-efficient report** rejects unknown or negative reports; it is not proof of actual hardware encoding, nor a forced hardware encoder. A dedicated WebCodecs/muxer pipeline and exact measured output FPS remain future work.

The in-memory queue holds up to four independent encoded project snapshots. Queued/running jobs keep their referenced local media pinned even when edit history is cleared. Run Queue processes serially; cancellation or failure pauses remaining jobs, does not publish partial files, and preserves completed downloadable outputs. Remove completed jobs to free the shared 100 MiB buffer. Clearing or closing the project cancels jobs and revokes result URLs. Browser autoplay/encoder policies may require another user tap to run a subsequent job. Do not close or background the editor during a recording. No remote uploads or persistent export queue storage is used.

## W52 offline video-only WebCodecs foundation

Select **Offline WebCodecs (video only)** in Advanced export. This is an explicit silent-output mode; the W51 audio-enabled real-time path stays the default. Select MP4 (AVC) or WebM (VP8/VP9). Browser support is checked with VideoEncoder.isConfigSupported, and the selected hardware/software preference is passed to the encoder (advisory, not proof). Offline rendering uses source-relative seek times for each 30/60 FPS output timestamp; it does not interpolate source frames or guarantee frame-accurate source decode on all browsers. Output sample counts and timestamps are checked; reordered AVC samples, changing AVC configuration, missing frames and over-budget buffers fail closed. MP4 uses CFR sample durations and WebM uses nominal default duration with millisecond timestamps. The muxers are local, bounded and dependency-free. Synthetic encoded packets are decoded and checked with FFmpeg/ffprobe in automated tests. The real-browser path additionally checks dimensions, duration and seekability before publication.

Offline output integrates with the export queue, cancellation and existing canvas composition. The current engine is video-only; projects with audio edits or dissolves are gated to the existing audio-enabled real-time engine. The 60-second/100 MiB and pixel-effect constraints remain. Audio muxing, longer streamed output and hardware/device validation remain subsequent milestones.

## W53 offline mixed-audio WebCodecs export

The optional **Offline WebCodecs (mixed audio)** engine uses the existing audio-export plan and processing graph to mix native clip audio and independent/detached tracks locally into 48 kHz stereo PCM. Trim, offset, mute, clip gain, fades, keyframe gain, pan and supported processing settings are carried over. Video and audio share the rounded 30/60 FPS duration. The offline engine encodes AAC-LC for MP4 or Opus for WebM, with separate sample tables/edit-list priming for AAC and OpusHead, codec delay, interleaving and end padding for WebM. It rejects missing/reordered packets, incompatible decoder configuration, insufficient sample coverage, cancellation and combined buffer overflow. The original real-time and explicit video-only modes remain available.

All audible sources (including native video) must fit the existing 12 MiB/60-second per-source and 24 MiB/120-second aggregate decode limits. Speed-adjusted audio, dissolves and other previously gated effects are still unsupported. Native footage without a decodable audio stream must be explicitly muted, or exported using the real-time path; a decode failure is never silently discarded. Browser codec support and encoder delay behavior vary and incompatible output fails closed. The mode is experimental until real-browser/device testing succeeds.

Run `node --test tools/web-test/video-offline-w53.test.mjs` for real AAC/Opus mux packet and timing tests, mocked encoder lifecycle, and audio edit planning. The FFmpeg fixtures contain silence and a delayed tone and check both audio and video decode, duration and seekability. For optional browser verification, run `node tools/web-test/browser-video-studio-offline-w53.mjs` with Playwright Chromium/WebKit installed (or `--system-chromium`). The current environment's Chromium launcher has no underlying binary, so browser and mobile playback remain unverified.

## W54 bounded disk-backed longer export

In Advanced export, choose **Long export (local disk)** and then the main Export button. This opt-in real-time MediaRecorder mode supports 1–180 seconds, up to 32 clips, native audio/clip volume, and the existing visual effect, resolution, bitrate and cadence guards. It requires secure-context Origin Private File System (OPFS) writable files and Web Locks. The estimated output must fit the 256 MiB disk budget; actual output is checked independently. Reduce bitrate if the estimate or storage budget is exceeded. Existing 60-second/100 MiB encoders, audio-edited projects and queue behavior remain unchanged. The disk-backed mode is direct-export only; speed ramps, independent/audio-processing edits and offline longer encoding are not yet enabled.

Encoded MediaRecorder blobs are written in order rather than assembled into a whole in-memory array. Pending writes are capped at 8 MiB and 32 chunks; storage backpressure, quota errors, timeouts and cancellation fail closed. After recording finishes, the file is closed, size-checked, and verified by the existing video metadata and start/end seek checks before any download is exposed. An exclusive origin lock keeps the temporary file alive for the result and prevents tabs from overwriting one another. Save the verified file before editing, discarding the result or closing the page. Discard export result explicitly frees the temporary file and releases the lock. Cancelled or failed jobs clean up and can be retried from the unchanged project, not resumed mid-stream. If a tab crashes before cleanup, the next disk export removes the abandoned temporary file under the lock. No project or media is uploaded.

Run `node --test tools/web-test/video-export-w54.test.mjs` for storage lifecycle, cancellation, retry, budget, failure, and 75-second MP4 byte-order/FFmpeg decode checks with a simulated storage backend. The opt-in `node tools/web-test/browser-video-studio-export-w54.mjs` fixture exercises actual browser cancellation, retry, 75-second output, download and OPFS cleanup on desktop/mobile-sized Chromium/WebKit. Current system Chromium has no executable behind its launcher; the browser fixture is not verified in this environment.

## W55 export verification and compatibility

Every newly encoded MP4/WebM export (real-time, offline, disk and queue) now inspects the actual output signature, bounded track metadata, codec identifiers, and expected video/audio stream counts. It requires exactly one video stream and the requested audio presence. Metadata inspection uses bounded Blob range reads (4 MiB metadata, 2,048 reads), accepts normal/fragmented MP4 and ordinary/unknown-size streaming WebM, rejects unsupported/malformed metadata, and is cancellable. Browser decode/metadata and start/end seeking are still mandatory. Offline checks now reject nonfinite durations and wrong seek positions. The visible result and queue report inspected codec identifiers; this is structural and sampled playback verification, not proof of complete frame-by-frame decode, audio audibility, colour accuracy or universal player compatibility.

The explicit **Use compatible 30 FPS settings with audio** action selects Compact, browser-managed encoding, browser-selected MP4/WebM, and 128 kbps audio. For longer projects it selects the existing disk mode only when private storage is available and the project is supported. It never silently changes settings, strips edits, or switches to video-only. Existing exact-copy behavior remains available and is not described as re-encoded/verified.

Run `node --test tools/web-test/video-export-w55.test.mjs` and the W52/W53 mux tests for FFmpeg-generated files, malformed input, cancellation, track mismatch and metadata read bounds. The opt-in `node tools/web-test/browser-video-studio-export-w55.mjs` fixture checks actual supported recording formats and downloads in Chromium and WebKit with desktop and mobile-sized viewports. GitHub Actions' Video export compatibility workflow runs regression tests on relevant PRs and provides a manual browser job. The system Chromium launcher in the current workspace cannot find its executable; the browser fixture and workflow require execution on a properly provisioned runner. Mobile-sized browser emulation is not physical-device certification.

## W56 explainable, non-destructive Auto Edit review

The existing local Auto Edit planner now explains each proposed cut with a visual rank, evidence support score, sample count, approximate source-time coverage and warnings about sparse or non-comparable observations. The support score combines coverage (60%), sample count capped at four (25%) and comparable frame pairs (15%). Coverage estimates the union of each sampled frame's half-second neighborhood on either side, clipped to the cut; it is not a measure of decoded footage or a statistical probability of edit quality. No trained model, semantic recognition, transcript, upload or external AI service is used.

Expand a draft's cut review to include or exclude individual cuts. Its retained duration and timeline offsets update without modifying the project. An empty review cannot be applied. Optionally keep current project framing instead of the preset aspect. Apply validates the original captured source ranges and reviewed subset, rejects stale results and creates exactly one undoable history step. Original files, grades, constant speed and gain are preserved; the existing restrictions on advanced timeline edits remain. Review lists proposed ranges, not rendered video playback.

Run the Auto Edit planner, apply and editor integration tests for evidence, subset validation, stale-snapshot rejection, timing, framing and Undo. The browser Auto Edit fixture also exercises the review controls when Playwright browser binaries are installed.

## W57 motion graphics and reusable animated templates

Use **Motion graphics** in the timed-text or visual-layer inspector. Soft fade, rise and exit, slide across, scale pop and slow drift share a deterministic source-clock interpolation; the edge duration is in playback seconds, capped at half the cue/layer duration for short items. Change title style independently, or select Motion lower third, Pop headline or Drifting title from the existing text template picker. Save my style also remembers the selected motion in the current session. Applied title and overlay settings persist in local drafts (v42 metadata, v43 verified); older drafts remain unchanged and older readers reject the new versions. The session-only custom template library is not stored separately in a draft.

The same canvas compositor draws animated still and moving-video overlays, title or caption blocks (including karaoke), and their transforms in rendered preview and supported export paths. Hit testing uses the animated geometry while dragging edits the underlying placement. Trim, split and duplicate retain source-time animation anchors. Motion does not change the source video/audio; moving overlays retain their existing silent, bounded proxy. Background replacement and clean-plate sources are not normal visible layers and do not use overlay animation. Existing audio, speed, effects, export and device-performance gates still apply. This is preset-based motion graphics, not an arbitrary vector/particle or graph editor.

Run `node --test tools/web-test/video-motion-w57.test.mjs` for motion timing, strict validation, animated hit testing, draft round trips, downgraded manifests, preserved export plans and canvas operation parity. Run `node tools/web-test/browser-video-studio-text.mjs --w57` with Playwright Chromium/WebKit installed for synthetic rendered preview, motion draft and burned-in title/overlay output checks. Physical-device playback and actual encoder performance still require acceptance testing.

## W58 compositing controls and mask/track diagnostics

Open **Compositing & diagnostics** in Background & object mask. Choose whether normal overlays or titles are drawn on top, multiply each normal overlay's opacity (0–100%), and optionally include overlays/titles in W48 grain and vignette. The base color stack remains before graphics; visual transitions remain after graphics and captions stay above transitions. Background and clean-plate bindings are not normal overlays. These settings are per-clip, undoable and persisted in metadata/verified drafts v44/v45; restoring defaults leaves other effects unchanged. Existing effects/advanced-grade incompatibility and export resolution gates still apply.

Enable mask & tracking diagnostics while the panel is expanded to see a low-resolution output-space mask (keyed foreground alpha, refined/geometric selection, or repair selection). Mean coverage and partial alpha are sampled indicators, not segmentation accuracy or a guarantee of successful object removal. Tracking reports recorded/interpolated/held positions, sample gap, points outside the visible crop and missing or inactive targets. No model confidence score is invented. Diagnostics do not alter rendered video or export pixels and are capped at 128 pixels on the longest edge and five updates per second during playback. The editable brush preview remains source-space.

Static geometric refined masks reuse a single bounded cache invalidated by shape, refinement, resolution or subject-matte changes. Shared tracking geometry avoids duplicate layer/text mapping when neither is being dragged. Subject-matte morphology and feathering use linear-time separable deque/rolling-window passes with the same zero padding and per-pass byte rounding as the prior implementation. Hit testing respects animated tracked layers, consumed backgrounds/plates, compositing opacity and title/overlay order.

Run `node --test tools/web-test/video-effects-w58.test.mjs` for draft versioning, export plan retention, tracking diagnostics, compositor order, bounded preview-only inspection, cache invalidation and byte-for-byte refinement parity with the original algorithm. `node tools/web-test/browser-video-studio-effects-w42.mjs --w58` exercises the controls and diagnostic output with synthetic footage and verifies exported mask pixels when a supported Playwright browser is installed. Actual device speed, browser GPU conformance and physical mobile testing remain unverified.

## W59 audio repair, loudness review and soundtrack ducking

Audio quality includes explicit 50 Hz and 60 Hz hum reduction (three narrow harmonic notch filters) and a dialogue EQ preset (100 Hz high-pass, 2.5 kHz presence boost and 8 kHz low-pass). These are basic filtering tools, not speech isolation, neural restoration or broadband noise removal. Applied presets are shared by independent/native preview and both export audio engines. New presets require draft v46/v47; existing projects retain their previous draft versions.

Pause playback and choose a clip or track, then **Review selected trim loudness**. Raw sample RMS and peak are reported in dBFS along with near-clipped sample fraction. Suggested gain targets −18 dBFS RMS while respecting −3 dBFS sample peak and the existing 0.01–4 gain bounds; it may produce a quieter result. Silence or unsupported gain is not normalized. This is not integrated LUFS, true peak, processed-mix measurement or a repair of clipped samples. Apply explicitly to replace the existing normalization gain, or discard; whole-source peak normalization remains available.

For soundtrack ducking choose a separate imported audio track without existing volume keys and an audible current video clip. Analyze local clip audio at the selected activity threshold, merging nearby activity and generating a bounded set of source-time volume keys with attack/release. Review interval/key count before applying; the keys are editable and Undo is atomic. No speech recognition is used, so music and noise can trigger ducking. Existing volume keys are never overwritten. The analysis is local, limited to 12 MiB/60-second decodable sources, and only the selected clip is analyzed. Re-review after changing source trims, speed or timeline offsets; ducking is baked editable automation, not live sidechain compression.

The full offline mixed-audio export now uses the same final high-ratio peak-protection compressor as preview/real-time export when audio processing is active. The independent-track pre-mix feeding real-time export remains un-limited to avoid double compression. Actual Web Audio implementations and encoder timing can vary; sample protection is not certified true-peak limiting.

Run `node --test tools/web-test/video-audio-w59.test.mjs` for sample metrics, activity timing, existing automation protection, draft compatibility, shared filter graph, final mix topology and stale review checks. Run `node tools/web-test/browser-video-studio-audio.mjs --w59` on a supported Playwright installation for local synthetic audio review, preset draft restore and decoded output checks.
