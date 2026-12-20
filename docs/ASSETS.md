# Mimo’s Island

All new scenery is original procedural geometry in `apps/ui/src/states/IslandScene.tsx`. The island, water, rail loop, locomotive, cars, clouds, birds, flags, tree grove, flowers, tower, arena, cottages and station use project code under the same terms as JaitraPlay. No third-party models, textures, fonts or sound files are bundled. The renderer is [Three.js](https://github.com/mrdoob/three.js/blob/r180/LICENSE), MIT. Mimo reuses the existing project companion. Icons and stickers are Unicode text drawn by the system font. Narration uses the existing volume-capped local voice.

## Activity placement

Story Nook includes Kind Words for conversational practice and Animal Sounds for listening. Number Garden includes My Day for sequencing and time. Word Woods retains ABC Play alongside the literacy activities enabled by the grown-up. Move & Play Arena needs the camera games setting. Make Studio and Road & Rail Town are playable.

A finished quiz attempt, matched board, solved clock, final story page or completed practice round earns a sticker. At three stickers the island gains flags. At six the book shows the ocean-blue car colour for Road & Rail Town. The local total determines both unlocks.

## Measuring frame rate

Run `npm run dev` and open `/island-bench.html` in the foreground at the desired viewport. The harness runs the island with the pose worker on synthetic 640 × 480 frames, waits four seconds, then counts animation frames for ten seconds. It reports viewport, WebGL renderer, drawing buffer width, worker backend and completed samples. Zero samples means the result measures the scene alone. Synthetic frames cannot establish live camera performance.

## Road Trip
Three.js primitive cars, scenery, canvas signs and Web Audio sounds are generated locally. Emoji use system fonts. MediaPipe Face Landmarker float16 v1 from Google is hash-pinned in setup-camera.mjs. No frames are stored.

Jaitra Express uses original procedural Three.js engines, coaches, tracks, stations and passengers, system emoji and synthesized whistle tones.

## Make Studio (T-017)
Original Canvas paths for the car, train, cat and Mimo. Stamps and controls use system emoji. All pad sounds are original Web Audio synthesis. No external art or recordings.

## Road and rail overhaul (T-018a2)

The steam, electric and bullet engines, vehicles, crossings, skyline and balloons use original geometry. The sky reflection map is a locally generated floating-point HDR panorama with a sun and horizon. The screen-space shading pass and synthesized horns use no external artwork or recordings.

For comparable benchmarks open /road-bench.html and /rail-bench.html separately at 2560 × 1440. Both send blank 640 × 480 frames to the camera worker at up to 30 Hz. Compare actual drawing buffer width alongside frame rate because adaptive rendering can reduce resolution. The optional ?live mode uses the camera.

## Island activities in v1.2

| Place | Additions and artwork |
| --- | --- |
| Word Woods | Letter Trace paths, Keyboard Letter Hunt and Type My Name use letters and keyboard prompts. ABC pictures vary by word and case. |
| Number Garden | Count & Drop, Show Me with Fingers, Shape Sorter, What Comes Next? and Set the Clock use objects, shapes and clock faces. |
| Puzzle Tower | Thumbs Quiz, Mouse Maze, Jigsaw, My Day in Order, Spot the Difference and Odd One Out use local boards and picture choices. |
| Move & Play Arena | Mimo Says, Balloon Pop, Freeze Dance, Number Hop and Make the Shape use gesture targets and pose cues. |
| Story Nook | Build-a-Story combines hero, place and friend icons with six narrated pages and a local fallback story. |
| Make Studio | Colouring Book and Music Pads use the drawings and sounds described above. |
| Road & Rail Town | Road Trip, Jaitra Express, Car Wash, Build-a-Track and Night Drive share vehicle art, with foam, track pieces and night lighting for individual modes. |

The Island and driving scenes load on demand. User photos and face crops
are private runtime data and stay outside the distributed artwork.

## Loco Pilot (LP-04)

The WAP-7, WDP-4D, Vande Bharat, WAG-9, LHB coaches and SLR are original
procedural meshes in `apps/ui/src/locopilot/stock.ts`. They use the vehicle
classes in `data.ts` and the simulation's 23.54 m vehicle spacing. Dimensions
and paint details are approximations. No external photos, logos, models,
recordings or texture files were imported.

`scene.ts` generates terrain heights, surface grain, rain, track and vegetation.
`render.ts` uses the installed Three.js Sky, CSM and SMAA examples.
`sound.ts` synthesizes the motor, rail, brake, coupling, horn, guard and
station sounds with Web Audio. Since LP-18 the horn is a recording, see below.

The eight `docs/screens/locopilot/lp04-*.jpg` files are 2560 × 1440 geometry
previews rendered with standalone OpenGL on the RTX 3050. Each pair uses the
same side camera and position (Plains and Desert 540 m, Kasara 1350 m,
Konkan 1750 m). The preview shader uses vertex colors, directional lighting
and fog. It omits canvas lettering, texture maps, rain, sky reflections,
shadow passes, bloom, SMAA and HUD. These are not Electron captures or
frame-rate measurements.

## LP-06 Loco Pilot

The following [Poly Haven assets](https://polyhaven.com/license) use CC0 1.0.
Files live under `apps/ui/public/locopilot/`. Each surface set includes 1K diffuse,
OpenGL normal and roughness maps.

| Source | Use | Licence |
| --- | --- | --- |
| [Kloofendal partly cloudy](https://polyhaven.com/a/kloofendal_38d_partly_cloudy) | HDR sky and lighting | CC0 1.0 |
| [Grass ground](https://polyhaven.com/a/grass_ground) | Grass | CC0 1.0 |
| [Brown mud](https://polyhaven.com/a/brown_mud) | Soil | CC0 1.0 |
| [Rock face 03](https://polyhaven.com/a/rock_face_03) and [Rock wall 02](https://polyhaven.com/a/rock_wall_02) | Ghat diffuse layers, 1K | CC0 1.0 |
| [Rock face](https://polyhaven.com/a/rock_face) | Cuttings and tunnels | CC0 1.0 |
| [Gravel](https://polyhaven.com/a/gravel) | Ballast | CC0 1.0 |
| [Metal plate](https://polyhaven.com/a/metal_plate) | Rail steel and masts | CC0 1.0 |
| [Concrete floor](https://polyhaven.com/a/concrete_floor) | Sleepers and platforms | CC0 1.0 |
| [Coarse rust](https://polyhaven.com/a/rust_coarse_01) | Rail web and vehicle weathering, including grime.ktx2 | CC0 1.0 |
| [Small tree](https://polyhaven.com/a/tree_small_02) | Simplified GLB and 1K leaf opacity map | CC0 1.0 |
| [Wild rooibos bush](https://polyhaven.com/a/wild_rooibos_bush) | Simplified GLB and 1K foliage opacity map | CC0 1.0 |

The fleet geometry and vertex paint are generated locally from the project's stock
prototypes. No logos or third-party train meshes are used. Run
`node tools/locopilot-blender/source.mjs` from the root with Node 26, then
`blender -b --factory-startup -P tools/locopilot-blender/bake.py` with Blender 4.3.
For both vegetation sources place the 1K glTF as `.tools/<source_id>/model.gltf`
with its referenced binary and textures alongside. Encode the rust roughness JPEG
with Basis Universal using `-ktx2 -mipmap -linear` to regenerate `grime.ktx2`.

## LP-10 Kasara alignment

[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), via
[Geofabrik Western Zone, India](https://download.geofabrik.de/asia/india/western-zone.html),
western-zone-261213.osm.pbf, 13 December 2026. The derived database
`apps/ui/src/locopilot/kasara.json` is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
The file stores chainage, east and north in metres relative to 19.647 N, 73.474 E,
and the contiguous tunnel and bridge intervals. The shortest connected rail path
between main-line nodes near KSRA and IGP penalises service tracks tenfold.
This selects one parallel line. Operating direction is unverified.
It contains 221 vertices, seven tunnels and one bridge over 14,086 m.
The renderer smooths the centreline between vertices. The 1 in 37 climb from
km 1 to km 11, nominal curve resistance and speed limits are gameplay parameters.

## LP-10 valley terrain

`apps/ui/src/locopilot/terrain.json` stores 50 m samples in rows of alternating
elevation and packed sRGB. The grid starts 3.2 km left and 4 km behind the
origin. Kasara uses the east/north frame above. Other routes use representative
transects oriented along the bearings below. Heights are relative to the
starting datum and blended into the track formation within 260 m.
Tiles span up to 800 m with 50 m and 200 m detail levels.

| Route | Start (N, E) | End (N, E) |
| --- | --- | --- |
| Plains | 19.250, 73.140 | 19.298, 73.170 |
| Kasara–Igatpuri | 19.64823, 73.47359 | 19.69444, 73.56389 |
| Konkan | 16.810, 73.510 | 16.756, 73.510 |
| Desert | 26.300, 71.400 | 26.300, 71.480 |
| Speed track | 21.230, 73.080 | 21.356, 73.080 |
| Mumbai–Ahmedabad (Ahmedabad approach) | 22.700, 72.710 | 22.960, 72.610 |

Elevation sampled and rounded from [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/)
under its free and open licence. Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014
and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European
Union and ESA. All rights reserved.

Colour sampled and rescaled from [Sentinel-2 cloudless 2016 by EOX IT Services GmbH](https://s2maps.eu/),
containing modified Copernicus Sentinel data 2016 and 2017, under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The source was the
s2cloudless_3857 layer at zoom 12. Near scenery reuses the Poly Haven assets above.

## LP-15 realism evaluation

The route captures under `docs/screens/locopilot/` show the before/after evaluation
of these assets. The LP-15 result note records the release gate outcome.

| Source | Candidate use | Licence |
| --- | --- | --- |
| [IR WAP-7 / WAG-9](https://factory.railisland.com/model/proc-vehicle-ir-wap7/) by Rail Island | WAP-7 and WAP-7HS red and white bodies | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| [IR WDP-4D](https://factory.railisland.com/model/proc-vehicle-ir-wdp4d/) by Rail Island | Diesel locomotive body | CC0 1.0 |
| [IR LHB coach](https://factory.railisland.com/model/proc-vehicle-ir-lhb-coach/) by Rail Island | Rajdhani chair car and AC three-tier bodies | CC0 1.0 |
| [Vande Bharat](https://factory.railisland.com/model/proc-vehicle-ir-vande-bharat/) by Rail Island | White/blue head and intermediate cars | CC0 1.0 |
| [Shinkansen E5 / H5](https://factory.railisland.com/model/proc-vehicle-shinkansen-e5/) by Rail Island | Hayabusa head and intermediate cars | CC0 1.0 |
| [Boulder 01](https://polyhaven.com/a/boulder_01) by Rico Cilliers | Scan reduced to 270 triangles for outcrop and scree instances | CC0 1.0 |
| [Cliff Side](https://polyhaven.com/a/cliff_side) by Dario Barresi, James Ray Cock and Jenelle van Heerden | Triplanar cliff diffuse layer, resized and retinted | CC0 1.0 |
| [Coconut palm tree](https://poly.pizza/m/bXUTyfiwqBb) by Poly by Google | Konkan palms, decimated and resized | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |

The Rail Island train bodies were rescaled to the existing visual coupler spacing,
with separated glazing and vertex weathering. The bake omitted meshes named for
lettering and emblems.
The existing running gear, vehicle spacing and physics remain in use. The broadleaf
tree and shrub scans and distance impostors are the LP-06 assets listed above.
Near-field colour samples the existing Sentinel-derived ground data. Parcel shapes
and the crop/soil mix are procedural.

Public photo references include the
[WAP-7 at Mumbai Central](https://commons.wikimedia.org/wiki/File:WAP-7_Locomotive_outside_Mumbai_Central_Passenger_station.jpg),
[WDP-4D hauling the Konark Express](https://commons.wikimedia.org/wiki/File:WDP4D_05112016.jpg),
[Rajdhani LHB rake](https://commons.wikimedia.org/wiki/File:LHBRajdhaniRake.jpg),
[Vande Bharat near Mumbai](https://commons.wikimedia.org/wiki/File:Vande_Bharat_Express_around_Mumbai.jpg),
and [E5 at Tokyo Station](https://commons.wikimedia.org/wiki/File:E5_Series_Shinkansen.JPG).
The Western Ghats dark basalt and reddish-brown laterite palette follows descriptions
from the [International Union of Geological Sciences](https://iugs-geoheritage.org/geoheritage_sites/deccan-traps/).

## LP-18 Loco Pilot horn

| Source | Use | Licence |
| --- | --- | --- |
| [Train Horn](https://freesound.org/s/248229) by CouleurCasquette, recorded in Haridwar, India | `apps/ui/public/locopilot/horn.wav` | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |

Changes: the Freesound preview MP3 was mixed to mono at 32 kHz, cut to 3.2 s starting at 1.6 s, crossfaded
over 0.4 s so that it loops, and normalised. The licence was checked on the Freesound page on 20 Dec 2026.
A synthesized two-tone horn in `sound.ts` plays only until the recording has decoded.

### ROUTE-01 maglev corridors
Mumbai–Delhi and Chennai–Bangalore reuse the LP-21 guideway and stations. Terrain, skylines, Gateway of India and India Gate silhouettes are original procedural geometry in locopilot/scene.ts. No external assets.

## COACH-01 rolling stock

The coach signs, liveries, faceted coal loads and vehicle fittings in
`apps/ui/src/locopilot/stock.ts` are original procedural work. Contact shading
is baked into vertex colours. The shared fleet material reuses the existing
CC0 rust_coarse_01 normal texture. No external artwork or logos were added.

- Nilgiri hills and Araku valley use original procedural alignments, height fields, plantations, hill stations and waterfalls generated by JaitraPlay. No external assets.

## GOODS-01
Original procedural JaitraPlay freight stock, picker drawings, corridor scenery and synthesised voices. No external assets.

## ROUTE-03
Original JaitraPlay procedural Kashmir scenery, bridge spans, winter Vande Bharat details and snowfall. No external assets.

ROUTE-04 — Original procedural scenery for Assam and the Barak valley, including the Saraighat truss, bamboo houses and hill viaducts. No external assets.
