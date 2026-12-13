# T-009 — Revise PRD, HLD and LLD to v1.1 (.docx)

## Context
Use python-docx to edit the three files in `docs/` in place: `JAITRA Play _ MVP Product Requirements
Document.docx`, `JAITRA_Play_HLD_v1.0_Complete.docx`, `JAITRA_Play_LLD_v1.0_Complete.docx`. Save as v1.1
(update titles and version fields; rename the HLD/LLD files to `_v1.1_`). Add a change log table at the top
of each. Keep the existing styles. Reflect what is actually implemented by T-002 to T-008 (read their
result notes in `C:\Guru\Learning\_codex\outbox`).

## Required changes
- **Everywhere:** "TV-based companion / Ubuntu appliance / HDMI / kiosk" becomes a companion on the home
  Windows 11 PC with a 27" 1440p ViewSonic monitor and an EMEET camera on top.
- **PRD:** new interaction model: desk mode (default, mouse, 50–80 cm) plus room mode (full-body camera
  games, chosen per game, grown-up default). Rewrite the "walks up to the TV" scenarios. Launched on
  demand, fullscreen with a windowed toggle, Exit behind the grown-up gate; this replaces 1.0's
  "auto-launch kiosk appliance". Audio: Windows default output plus an in-app volume cap. Face
  recognition: enroll once, live box and name, no re-prompting. Hand gestures. Note benefits gained
  (close camera and mic, GPU, same OS for dev and runtime).
- **HLD:** target platform and hardware table (Ryzen 5 5500, RTX 3050 6 GB, Windows 11). ADR-001: a
  low-impact always-on core plus an on-demand Electron. ADR-009 (kiosk account) is SUPERSEDED. ADR-011:
  Electron fullscreen with a windowed toggle. New ADRs: desk/room modes; GPU recognition in the core
  (ArcFace, ONNX Runtime CUDA → DirectML → CPU; buffalo_l non-commercial licence); GPU detection worker
  in the UI. Section 10 deployment rewritten for Windows. Risk register: remove TV/soundbar and Wayland
  risks; add camera contention with other apps, SmartScreen/Defender, display scaling and model licence.
- **LLD:** window spec, size tokens per mode, recognition API shapes (from T-002), tracking/smoothing and
  sticky identity parameters (T-003), gesture event contract (T-004), volume cap, `%LOCALAPPDATA%` paths,
  idle manager, and the test plan (replace T-KIOSK tests with grown-up gate and windowing tests).
- Verify each file opens (re-read with python-docx) and report word counts before and after.
