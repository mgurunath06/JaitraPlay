# T-032 recognition-offline

> Folder rule: repo tree only; nothing under `_codex` except the result note. AGENTS.md token rules.
> Never delete or overwrite face data, embeddings or backups.

Owner screenshot, Setup → Camera check, 14 Dec 18:15: camera on, person boxed as **"Unknown"**, status
**"Face GPU · Unknown · Recognition offline"**, and **"Pose CPU"** (expected GPU).

1. Find why recognition is offline: is the core service running and healthy (process, port, health endpoint, its
   recent log lines)? Does the `.venv` still resolve after T-026 (nothing pointing into `_codex`)? Does the face model
   load on CUDA? Did the LP-10/LP-11 Electron/GPU benchmarks leave anything holding the GPU/camera, or change config?
   Is Jaitra's identity store present and readable (count only, don't print embeddings)?
2. Fix the root cause so recognition comes back on its own after reboot, and make the Camera check say WHY when offline
   (e.g. "core not running", "model failed on GPU") instead of just "offline".
3. Pose should use the GPU delegate when available; find why it fell back to CPU and fix it, keeping CPU as fallback.
4. If something can only be checked with owner-only folders you can't read, list exactly which file/line Claude should check.
Tests: standard suite; add a test for the offline-reason message.
