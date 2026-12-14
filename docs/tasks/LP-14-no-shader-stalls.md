# LP-14 loco-pilot-no-shader-stalls

> Folder rule: repo tree only; nothing under `_codex` except the result note. AGENTS.md token + frame-rate rules.
> Runs without the sandbox: touch only the repo, `.tools\`, Electron temp/cache; close everything you start (except step 4).

Your LP-13 trace found it: attaching the HDR environment AFTER first render forces new shader variants, and they link
synchronously (GetProgramiv waits, 2.3–2.8 s), so Cockpit runs 2–10 fps and Outside/Movie hitch. Fix by design:
1. **Never change shader variants after the first frame.** From the very first render every material already has its
   final defines: set `scene.environment` to a placeholder PMREM texture of the SAME kind (e.g. PMREM of three's
   RoomEnvironment, same size/type/mapping as the HDR result) and later only swap `.environment` to the real HDR PMREM
   texture — same variant, no relink. Same rule for shadows (enabled from frame 1, only map size may change at load),
   fog, tone mapping, LOD/terrain/glTF materials, cockpit overlay materials and the speed-line/post passes:
   no toggling of defines/`needsUpdate` at runtime; adaptive quality changes resolution scale, shadow map size,
   vegetation count and LOD distance only.
2. Warm everything before showing the scene: `await renderer.compileAsync(scene, camera)` for each camera mode
   (cockpit, outside, movie shots) with all objects present (hide by `visible` after compile, never add new material
   types later). Use KHR_parallel_shader_compile (three does this in compileAsync) and keep the loading animation until done;
   target still <= 3 s.
3. Gate on the actual display (it is the ViewSonic VA3209-FHD, 1920x1080 @ 59.94 Hz): every route × Cockpit/Outside/
   Movie with camera changes included, avg >= 57 and 1%-low >= 54 (vsync-bound). Report the table. Don't revert to
   the old behaviour; if a gate still fails, name the exact remaining op from a trace.
4. When everything passes, apply the live update: close JAITRA Play, `npm.cmd run build` in the repo, relaunch
   JAITRA Play (this also applies T-033's Core version handshake). Confirm Core /api/v1/version matches HEAD.
