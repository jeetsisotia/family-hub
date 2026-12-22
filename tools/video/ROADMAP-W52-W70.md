# SARAH AI Video Studio: remaining milestones

W51 is the baseline. Advance one milestone at a time, preserve current functionality, and only mark implemented work after source changes and passing targeted/regression tests. Report real-browser/HW blockers separately. A milestone can be split into foundations and follow-ups; do not claim a complete capability when it remains unverified.

| Week | Scope and acceptance criteria |
|---|---|
| W52 | Offline WebCodecs video-only engine, bounded MP4/WebM muxing, fixed 30/60 FPS timestamps, queue integration, cancellation and FFmpeg packet validation. |
| W53 | Offline audio decoding/mixing, AAC/Opus encoding and audio/video muxing; verify A/V duration, timing, silence and independent track edits. |
| W54 | Bounded streaming/longer export, chunked storage and cancellation cleanup; no unbounded memory or partial publication. |
| W55 | Export verification, codec compatibility and mobile fallback; real Chromium/WebKit tests and CI where possible. |
| W56 | AI-assisted edit suggestions with explainable confidence and nondestructive review; local or explicitly authorized models only. |
| W57 | Motion graphics and reusable animated overlay/title templates, draft and export integration. |
| W58 | Advanced effects controls, compositing order and mask/track diagnostics. |
| W59 | Advanced audio repair, ducking and loudness review, with tested export parity. |
| W60 | Captions accessibility, multilingual handling and timeline editing quality. |
| W61 | Project bins, media search, source relinking and project portability. |
| W62 | Timeline workflow: keyboard shortcuts, ripple/roll/slip, snapping and multi-selection consistency. |
| W63 | Project recovery, autosave and conflict-safe version management. |
| W64 | Large-project performance, bounded caches, lazy decoding and responsive UI. |
| W65 | Professional presets, export diagnostics and integrated regression workflow. |
| W66 | Mobile touch controls, accessibility and small-screen playback/export. |
| W67 | Privacy/security audit, resource limits, malformed draft and media handling. |
| W68 | Browser/device compatibility matrix and measurable performance acceptance. |
| W69 | Production hardening, offline/service-worker updates, error recovery, documentation. |
| W70 | Final integration, gap audit and release readiness; document unresolved verification or feature limitations instead of silently marking them complete. |

Do not modify unrelated Family Hub functionality. Keep token usage medium and commit to the existing development branch only after checks, using a branch-head lease to avoid overwriting other work.

## W70 closeout

Local integration hardening is implemented: independent audio bins no longer block the realtime mixed render plan, combined draft/recovery/export regressions cover multiple source types, and release checks distinguish local passes, blocked browser coverage, missing static shell files and manual acceptance. See the W70 release instructions in README.md. Production release remains gated on complete repository synchronization, full real-browser CI, and physical-device/hosting verification.
