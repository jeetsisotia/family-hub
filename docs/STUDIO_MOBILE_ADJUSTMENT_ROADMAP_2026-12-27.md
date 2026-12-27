# Video Studio — mobile adjustment priorities

**Owner direction recorded 27 December 2026 (IST).** This is a separate SARAH AI Web Video Studio workstream; it changes neither the Android milestone scope nor the Android roadmap score. See [the separate-feature boundary](CONSOLIDATED_SCHEDULE_2026-12-24.md#separate-web-feature-not-part-of-this-roadmap-sarah-ai-video-studio-pr-289) and [Studio technical documentation](../tools/video/README.md). Baseline for the source inventory below: main `7334c8e4c1150e6c04909c0515f030418e917557`. Development and acceptance are sequential by priority; no release date, new platform capability or completion is claimed here.

## Confirmed source inventory vs open acceptance

The baseline contains:
- [Mobile workspace](../web/video-workspace.mjs): Adjust tab, Light/Colour and advanced panels, pinned preview/timeline, per-panel scroll bookkeeping, draggable preview size and full-screen preview controls. Existing controls must be reused or improved, not duplicated.
- [Studio shell](../web/video-studio.html): numerical colour and light outputs, preview quality options, original-frame clip thumbnails, a Before/After comparison surface, and HSL, RGB curves and colour-layer controls. The presence of markup does not establish live updates, touch ergonomics or export parity.
- [W47–W50 technical documentation](../tools/video/README.md): SDR looks, manual RGB gain/offset, bounded 3D LUT handling, HSL range adjustments, RGB curves and wheels, layered colour grades and portable layer presets. The documented preview/export, format, size and capability limits remain in effect; the existing scope of each preset or LUT is not automatically broadened.
- [Editor engine](../web/video-editor-core.mjs): existing non-destructive edit and validation paths. Reuse the single source of truth; do not create independent mobile-only grading or export values.

These are source/documentation observations, not a new physical-device acceptance result. The owner-reported adjustment interaction issues are open until reproduced and verified. The proposed improvements below are **not yet accepted**, even where an equivalent control already exists.

## P0 — make adjustments respond while dragging

Status: **Open / first priority**. Fix the familiar adjustment interaction before adding more controls.

- During a finger or pointer drag, update the displayed numeric value at every input change and render the selected clip's matching preview during the gesture, not only after release or Apply. Coalesce rendering work to avoid stale/out-of-order preview frames and avoid new media decodes for every pointer event.
- Keep the selected adjustment, its readout, and its control location stable while the value changes. Do not rebuild the surrounding list, jump the panel to the top, or unexpectedly change clip/adjustment selection. Normal vertical scrolling elsewhere in the panel must remain available.
- Acceptance: automate a trusted pointer/touch drag with multiple intermediate values, assert the readout and measurable changed preview pixels before release, exact final value, selected clip/control and scroll position retained, and a coherent single completed gesture when undoing/redoing. Include cancellation, rapid direction changes and a switch to another clip. Record performance observations and any capability limits; do not infer responsiveness from a final screenshot alone.

## P1 — precision, reset, and useful working space

Status: **Proposed / after P0**.

- Make each supported adjustment editable by exact numeric input and plus/minus step controls. Expose min/max, step, unit, neutral/default and invalid-value feedback from the existing engine, with appropriate touch and keyboard handling. Readout, slider, direct entry and preview must agree.
- Add individual reset to the correct neutral/default value without resetting other controls or unrelated clip properties. Preserve existing whole-group or colour reset only as a clearly separate action. Undo/Redo should recover the previous intended value or group action.
- Make the preview and adjustment panel independently expandable/collapsible where useful. Reuse the existing resize/full-screen affordances where suitable; return to the same clip, selected adjustment, time and usable scroll position on closing. Avoid obstructing the step controls, Export or timeline.
- Acceptance: boundary, invalid-value, step, direct-entry and reset tests; demonstrate persistence through selection change, undo/redo and saved-project reopen; test expansion/collapse, keyboard focus and small-screen visibility.

## P2 — mobile-quality presentation and colour workflow coverage

Status: **Proposed / gap audit first**. Some engines and controls already exist; improve discoverability, accuracy and ergonomics instead of building parallel implementations.

- Sharper timeline/clip thumbnails with the correct source frame and aspect ratio, bounded cache/decode cost and a readable fallback. Increase touch target sizes and spacing; check overflow, focus, labels and high-DPI rendering on small viewports.
- Group the adjustment inventory consistently as **Basic / Light / Colour / Advanced**. Keep existing controls reachable, stateful and semantically intact. Audit every current adjustment and its limits before moving or adding controls; maintain a mapping of existing engine ID, UI location, ranges/reset, preview, persistence and export support.
- Provide an intuitive HSL picker and access to the existing RGB/curves/colour-wheel tools. Preserve source-space vs display-space and SDR distinctions; provide accessible alternatives for gestures and expose exact values where supported. Do not label a preview-only tool as export-supported.
- Presets/LUT: make existing supported looks, validated local presets and LUT import/export discoverable. State the actual transform scope and file constraints; do not imply full grade/clip-state portability from a limited LUT or layer preset.
- Copy/paste selected adjustments and all supported adjustments: require explicit source/destination scope and selection, preserve the destination's unrelated edits, clip timing, audio, media and tracking unless the user explicitly requests otherwise, validate every field, and make a paste one undoable operation. Unsupported or incompatible values must produce clear failure or a reviewed omission, not a silent destructive overwrite.
- Before/After: reuse the existing comparison surface if suitable, compare the same clip, source frame and time at the intended before/after scope, and keep comparison controls/diagnostic overlays out of export. Verify comparison after adjacent clip selection, scrub, expansion and restore.
- Acceptance: inventory-to-controls and export-capability audit; responsive snapshots and real touch tests; deterministic non-neutral pixel checks; selected/all copy paste, reset and persistence/undo tests; valid/invalid preset/LUT fixtures and unchanged export constraints. Report what already worked, what was fixed, and what remains limited.

## P3 — actual mobile release acceptance

Status: **Pending / required before declaring mobile completion**.

Run the same non-sensitive synthetic/project fixtures on **physical Android Chrome** and **physical iPhone Safari**, each in portrait and landscape, and record device, OS/browser version, exact release SHA, capabilities, actual outcome and limitations. Browser-engine CI or viewport emulation is supplementary, not a substitute for either physical browser.

- Exercise P0–P2 interactions (drag preview, precise controls, scrolling, expansion, group switching, comparison, undo/redo), timeline selection and media import, with no hidden or unreachable primary actions.
- Export a representative edited video with sound and verify the saved file plays, duration/cuts/pixels/audio/gain are correct, and Export or a retry behaves honestly when the browser cannot support a requested format or edit. No silent video-only fallback, unsupported HDR/format claim or partial download passed as success.
- Verify autosave and project reopen/recovery, including a real interruption/reload, actual media availability, exact adjustment values, undo-safe scope and no ownership leakage between projects/tabs/accounts. Existing source-time, draft, storage-budget and cancellation rules remain binding.
- Log failures separately from blocked/unavailable tests. Require the existing exact-head Studio release gates and actual results; never turn a timeout, unassigned runner, skipped decoder, missing physical device or undocumented workaround into a pass.

## Tracking discipline

Every acceptance row starts Open/Pending. A source implementation, passing host test, desktop result, emulated mobile result and physical-device result are distinct evidence. Record exact commits, reproducible fixtures and observed results before marking an item accepted. Prioritize P0 immediately, then P1, then the P2 audited coverage and P3 device gate. P3 verification applies throughout development but remains mandatory at release.
