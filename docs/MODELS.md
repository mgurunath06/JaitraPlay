# Core face recognition

**Non-commercial research only.** The [InsightFace licence](https://github.com/deepinsight/insightface#license)
restricts the pretrained buffalo_l weights. Obtain separate permission before other use.
The core uses only the ArcFace recognition network `w600k_r50.onnx` from the
[v0.7 buffalo_l release](https://github.com/deepinsight/insightface/releases/tag/v0.7).

Run `uv run deploy/scripts/setup_faces.py` from the repository root before starting the core.
It installs or verifies `%LOCALAPPDATA%\JaitraPlay\models\w600k_r50.onnx` against SHA-256
`4c06341c33c2ca1f86781dab0e829f88ad5b64be9fba56e56bc9ebdefc619e43`.
The server checks the same digest before loading and never downloads weights itself.
Missing or invalid weights leave recognition unavailable (HTTP 503).

The core tries CUDA, DirectML and CPU in order among available ONNX Runtime providers.
The default GPU wheel supplies CUDA and CPU. DirectML requires a runtime build exposing
`DmlExecutionProvider`. The core warms up at startup and releases an idle GPU session
after ten minutes. The next request includes reload time.

## Loopback API

Supply aligned 112×112 JPEGs as plain base64 strings of up to 87,380 characters each.
The core decodes them in memory. Alignment belongs to the client.

- POST `/api/v1/identity/people/{id}/enroll` accepts `{crops, name?, relationship?}`
  with 5–10 crops. New people need a name and default to relationship `other`.
  Existing metadata can be reused. The response contains `id`, `provider` and `count`.
  A successful write replaces that person's samples with normalized 512-element embeddings.
- POST `/api/v1/identity/embed` accepts `{crops}` with 1–10 crops. The response contains
  ordered `results` with `name`, `similarity`, `decision` and `provider`, plus
  `needsReenrollment` listing legacy IDs. The separate legacy child profile maps to
  `jaitra` and remains untouched. Legacy samples never participate in matching.

Each person's best cosine similarity competes against the next person. In the
`face` section of `config.yaml`, `accept` defaults to 0.45, `margin` to 0.08 and
`reject` to 0.30. Acceptance requires both the threshold and the lead when a runner-up
exists. Scores at or below rejection are rejected. Other unmatched scores are uncertain.
Only accepted matches have names. With an empty gallery similarity is null.

## Reproducible smoke check

Run `uv run deploy/face_eval/core_check.py`. It fetches the
[AT&T Database of Faces](https://www.cl.cam.ac.uk/research/dtg/attarchive/facedatabase.html)
in memory and converts the portraits to 112×112 JPEGs. Subjects 1–20 enroll with photos
1–5. Photos 6–10 of all 40 subjects provide 100 genuine probes and 100 impostor probes.
Timing includes decoding, normalization and inference over 20 warm calls per batch size.
It excludes HTTP, gallery access and cold startup. This check cannot establish accuracy
on household camera footage.

## Local quiz questions on jaitrapc

Use **qwen3:1.7b**. It preserved the nine flowers in the counting task and
gave a clear matching instruction where the smaller model introduced an
unrelated time-of-day question. Both fit the 3.5 GB budget.

| Ollama tag | Quantization | Bundled licence | Validator + final guards | Preschool rubric | Decode tokens/s | Peak model VRAM (MiB) |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| qwen3:0.6b | Q4_K_M | Apache-2.0 | 29/30 | 25/30 | 200.0 | 663.3 |
| qwen3:1.7b | Q4_K_M | Apache-2.0 | 30/30 | 26/30 | 103.6 | 1401.7 |

On 2026-12-13 the RTX 3050 ran each model on the same 30 bank examples.
Each weekly focus (bm, st) covered all ten activities plus objects, riddles,
patterns, geography and colours. The model rewrites the prompt and hint
with thinking disabled, a 2048-token context and temperature 0.5. Choices,
answer key and explanation stay anchored to the example. Throughput divides
total generated tokens by total evaluation time. VRAM is the largest
Ollama /api/ps size_vram reading after a response, excluding other apps.

Initial automated scores were 30/30 and 28/30. Replaying the saved responses
after correcting the guard accepted both legitimate "Look and answer" prefixes
and rejected the smaller model's eight flowers for answer nine. Manual passes
required a correct, clear single answer, age-four vocabulary and a prompt
of at most 15 words. Both lost the two multi-pair memory tasks and two
advanced geography prompts (landform and map scale). The smaller model
also lost the counting item.

### Windows installation and lifecycle

Install Ollama from [ollama.com](https://ollama.com/download/windows) and run
`ollama pull qwen3:1.7b`. Core checks the local service on port 11434 and tries
`ollama.exe serve` on demand if unreachable. Setup and `/api/v1/health` show
model status. Games other than Build-a-Story request a pause in refills and unload the model with `keep_alive: 0`.
In Setup > Learning > AI model, hold an installed model such as `qwen3:4b`
for two seconds to save it. Core uses the saved choice first, then
`qwen3:1.7b`, then the smallest installed Qwen3 model. Only models up to
3 GB qualify. If none qualify, play uses built-in questions.

The server stays running. Questions can fall back during model warmup.

## Recognition and play in v1.2

The camera worker uses MediaPipe face detection, landmarks, hand gestures
and pose as needed. Camera check reports model timing and gesture latency.
Tuning exports contain measurements. Enrollment is a separate operation.
In grown-up mode, choose **+ Name** on a live box, add a relationship and
hold still. The worker accepts a fully visible face at least 64 pixels wide
with eye separation above 20 pixels. An off-centre face can qualify.

Core compares normalized ArcFace vectors locally. Review family photo groups
before assigning names. English relationships can include a family side.
Keep the protected enrollment, learned album and backups together when
moving PCs. Album controls allow undoing recent learning or returning to
enrollment. Keep legacy samples separate from the 512-dimensional model.

The installer downloads Vosk small English 0.15 for offline speech and
verifies ArcFace with the same setup scripts used by a checkout. The build
stages camera assets from setup-camera.mjs. Ollama runs separately.
Recent question signatures help avoid repeats across visits. Clock, letter,
blend and word exercises draw from expanded practice pools. The quiz bank
and Build-a-Story have local fallbacks when generation is unavailable.
