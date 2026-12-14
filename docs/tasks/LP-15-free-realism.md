# LP-15 loco-pilot-free-realism

> Folder rule + AGENTS.md rules (token, frame-rate 60/54 on the ViewSonic 1080p, real-world testing). Keep LP-14/14b wins.
> **Owner rule: NO buying.** Only free assets: CC0 (Poly Haven, ambientCG, Quaternius etc.) or CC-BY with attribution
> recorded in docs/ASSETS.md (check each licence page; skip anything NC/ND/unclear). Free ≠ allowed: verify the licence.

Owner verdict on lp11 screenshots: still looks like a game — trains are smooth boxes, ghat rocks are big rounded blobs,
fields flat, trees generic.
1. **Trains (biggest gap)**: search for free CC0/CC-BY models of WAP-7, WDP-4D, Vande Bharat, LHB coaches, E5-style
   bullet train; use them if licence-clean and good. Otherwise upgrade our Blender scripts substantially: real
   cross-section profiles (tumblehome, roof curve), cab nose shapes, panel lines, recessed doors/windows with frames
   and glass, handrails, ladders, roof equipment, under-frame boxes, detailed bogies (frames, springs, wheelsets,
   brake discs), CBC couplers, gangway bellows; baked AO + normal maps; livery textures with weathering/dirt.
   Compare side by side with public reference photos (do not copy logos).
2. **Rocks/ghats**: Poly Haven scanned rock models and cliff textures, triplanar + macro variation, scattered boulders
   and scree at the base, real Western Ghats laterite/basalt colours; no rounded blobs.
3. **Ground/fields/trees**: textured paddy/dry fields with patchwork from satellite colour, ballast shoulders, drains,
   grass tufts with variation; real scanned trees/bushes (CC0) with LOD and impostors; Konkan coconut palms from a free model.
4. Keep loading <= 3 s and the frame-rate gate; adaptive quality may trim density.
5. Save `lp15-<route>-<camera>.jpg` and before/after pairs; say honestly what still looks gamey.
