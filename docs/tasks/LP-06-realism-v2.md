# LP-06 loco-pilot-realism-v2

> **Folder rule (hard):** everything in the repo tree (`apps/ui/src/locopilot/`, assets in `apps/ui/public/locopilot/`,
> Blender scripts in `tools/locopilot-blender/`). Nothing under `_codex` except the result note. Follow AGENTS.md token rules.

Review of `lp04-kasara-after.jpg`: it reads as a **low-poly toy** (flat-shaded blobs for trees, smooth green cones for
hills, untextured box loco, flat grass). Owner wants **realistic**. Physics and gameplay stay exactly as they are.

## Do
1. **Real assets, CC0 only** (log each in docs/ASSETS.md with URL + licence): HDRI skies (Poly Haven), PBR textures for
   grass, soil, rock/laterite, ballast, rail steel, concrete platform, rust/dirt (Poly Haven / ambientCG), tree and
   bush models (Poly Haven or other CC0 scanned/realistic). If downloads are blocked in your sandbox, say so in the note.
2. **Rolling stock in Blender via Python script** (Blender portable in `JaitraPlay\.tools\` if missing): WAP-7, WDP-4D,
   Vande Bharat, LHB coach, SLR, WAG-9 with real proportions (LHB 23.54 m), bevelled edges, panel seams, recessed
   windows with glass, roof equipment, pantograph, detailed bogies/wheels/brake gear, buffers/CBC couplers,
   IR-style liveries as baked textures (no copied logos), grime/normal/roughness maps. Export glTF with 3 LODs, Draco/KTX2.
3. **Terrain & scene:** textured terrain with splat blending + normal maps, rock faces and tunnels on the ghat,
   instanced grass near the track, realistic trees with wind sway, proper ballast/sleeper/rail detail, OHE masts with
   cantilevers, water with reflections on Konkan, station with platform canopy and boards.
4. **Lighting/post:** HDRI image-based lighting, ACES tone mapping, SSAO, soft cascaded shadows, light fog/haze,
   bloom only on lamps. Keep adaptive quality; target stays 60 fps at 1440p on RTX 3050.
5. Save 1440p before/after JPGs per route to `docs/screens/locopilot/lp06-*.jpg` from the real renderer path.
Tests: standard AGENTS.md suite; asset loader test (all glTF/KTX2 load, LODs present). Report asset count, total MB, and
anything that still looks unrealistic.
