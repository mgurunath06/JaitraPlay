# LP-14b loco-pilot-hud-raster-and-rollout

> Folder rule + AGENTS.md rules (token, frame-rate, real-world testing). Keep the LP-14 wins; don't regress loading.

LP-14 fixed shader stalls (0 links after reveal; averages ~60 everywhere). Remaining 1%-low dips (38–51) trace to
Chromium **RasterDecoderImpl::DoEndRasterCHROMIUM Flush (~54 ms)** = DOM/2D raster over the WebGL canvas, not WebGL.
1. Find which DOM layers repaint during drive (Cockpit dashboard in Cab.tsx, HUD, speed lines, picture tokens,
   camera thumbnails, loading overlay leftovers): use Chrome paint-flashing/layer traces in Electron.
2. Fix: update HUD/cab text at <= 10 Hz and only when values change; animate only `transform`/`opacity` on
   composited layers (`will-change`), no box-shadow/filter/backdrop-filter/blur/large gradients over the canvas;
   pre-rasterise images at final size; or draw the cockpit dashboard and dynamic HUD inside WebGL (sprites/text atlas)
   so no DOM raster runs per frame. Remove any per-frame canvas2D draws.
3. Gate on native ViewSonic 1080p: all routes × Cockpit/Outside/Movie avg >= 57 and 1%-low >= 54.
4. **Rollout regardless of a remaining small miss**: the live app is still the old build where Cockpit runs ~5 fps,
   so roll out as soon as every view is at least as good as LP-14's table: close JAITRA Play only if no one has used it
   in the last 2 min, `npm.cmd run build`, relaunch, confirm Core /api/v1/version == HEAD (T-033 handshake). Report.
