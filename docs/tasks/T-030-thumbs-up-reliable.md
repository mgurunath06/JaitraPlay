# T-030 thumbs-up-reliable

Owner's first live drive (14 Dec 09:40, Road Trip, desk mode): thumbs up is not starting the car.

Evidence from `GET http://127.0.0.1:8765/api/v1/tuning` (road, thumb): hand size `handPx` p10 = 10 px,
p50 = 25 px, p95 = 39 px (wrist to middle knuckle) on a 640x480 frame. Thumb_Up score p10 0.49, p50 0.55.
So the hand is tiny in the frame and the sign score is right at the edge. `drive.ts` needs score > 0.34 and then
the Euro-smoothed signal > 0.44, so a flickering detection often never fires "go".

Make thumbs up work for a 4-year-old sitting at the desk about 60–100 cm from the EMEET on top of the monitor:

1. Camera resolution: request 1280x720 @ 30 fps for camera games (Road Trip, Jaitra Express, Thumbs answers,
   move games), fall back to 640x480 if the camera refuses. Keep frame processing on GPU; report fps and
   per-frame hand ms before/after on JaitraPC.
2. GestureRecognizer options in `apps/ui/public/camera/face-worker.js`: set `minHandDetectionConfidence`,
   `minHandPresenceConfidence` and `minTrackingConfidence` to 0.3 (currently library defaults 0.5).
3. Thumbs-up rule (desk mode): "go" when EITHER the MediaPipe sign is `Thumb_Up` with score >= 0.3 on either hand,
   OR a landmark rule using world landmarks says thumb extended and pointing up while the other four fingers
   are curled. Do not let `Closed_Fist` or `Open_Palm` trigger go. Keep Open_Palm = stop unchanged.
4. Replace the Euro smoothing for go/stop with a dropout-tolerant hold: fire when the gesture is seen in at least
   60% of frames over the last 300 ms. Go must fire within 0.5 s of a steady thumb.
5. Child feedback: a small hand chip in the corner lights up "👍" the moment a thumb is seen (before it fires),
   and while waiting to start, if no hand is seen for 4 s, Mimo says once "Show me your thumb, near the camera!".
6. Per-run gesture log for remote diagnosis: when `JAITRA_RUN_LOG_DIR` is set, append one JSON line per second to
   `gestures.jsonl` there: game, frame size, fps, hands seen, handPx, top sign + score per hand, go/stop fired.
   Scalars only, no images. Keep it small (cap ~2 MB per run).
7. Tests: unit tests for the new thumb rule and hold (low-score flickering thumb fires; fist and palm do not),
   plus the standard AGENTS.md tests. Rebuild the UI (`npm run build`) so the next launch uses it.
8. Core is stale: the running Core still returns 404 for `/api/v1/learning` and `/api/v1/identity/learning`
   (old Python from `_codex\logs\python`, T-029 restart failed). If no JAITRA Play window (electron.exe from the
   checkout) is running, restart Core via `deploy\windows\run-core.ps1` and confirm both routes return 200 and which
   python.exe it uses. If the app is open, do not kill anything; just report.

Report in the result: what changed, fps/hand ms at 1280x720, and the new thresholds.
