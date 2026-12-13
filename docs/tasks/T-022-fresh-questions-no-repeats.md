# T-022 — Fresh puzzles and questions every time (stop repeats)

## Owner report (21:26)
"In the puzzles etc., the questions are repeating. Please get fresh puzzles and fresh questions."

## Scope
1. **Find the cause first, from evidence.** Check how each game picks items (Letter Trace, Count & Drop,
   Mimo Says, Show Me with Fingers, Thumbs Quiz, island puzzles, Road & Rail missions/counting stops, and
   the T-018/T-018b local-AI provider). Likely: small fixed pools, random pick with no history, history
   kept only in memory (reset every launch), the AI provider falling back to the same bank items because of
   the ~10 s cold start, or the same seed each launch. Measure the current repeat rate over 50 simulated
   rounds per game and put the number in the result note.
2. **Remember what he has seen (persistent, per child, per game)** in jaitra.db: item signature, when shown,
   answered right/wrong. Never repeat the same item within the last ~200 items of that game or within 7 days,
   unless the pool is truly exhausted. Deliberate repeats only for learning: an item he got wrong may come back
   once, a few rounds later, in a *different* look (new objects/colours/positions).
3. **Generate instead of pick, where possible (procedural, offline, instant):**
   - Counting / Count & Drop / Show Me with Fingers / toll coins: vary the number (by level), the objects
     (cars, buses, trains, animals, fruits, balloons, stars…), colours, layout, sizes.
   - Patterns (AB, AAB, ABC, growing), odd-one-out, matching shapes/colours, big-small, more-less,
     what comes next, letter-sound picture picks, letter tracing order with different words/pictures.
   - Mimo Says / Thumbs Quiz: build prompts from templates × object lists × actions.
   - Signature = canonical description (type + answer + parameters), so the same puzzle in new clothes still
     counts as the same puzzle when the *idea* is identical; different numbers or objects count as fresh.
4. **Local AI as a refill, not a live wait:** a background job keeps a ready queue of ~30 validated AI
   questions per game type (warm Ollama at idle times, never during play, respect the game pause rule).
   Validate (answer present, no reading needed, picture-able, age 4) and dedupe against history and bank
   (normalised text + embedding similarity). If the queue is empty, use procedural items — never wait.
5. **Mix:** each session blends procedural, bank and AI items; gently rising difficulty within a session;
   no two consecutive items of the same type/object set.
6. **Grown-up view (Setup → Learning):** "fresh items today", repeat rate, and a "Reset what he has seen"
   button (backup first, T-020b rule). No reading required for the child anywhere.
7. **Tests:** no repeat within the window across app restarts, wrong-answer revisit uses a new look,
   signatures/dedupe, procedural generators cover levels, AI queue never blocks, exhausted-pool fallback.
   Simulate 3 days × 20 minutes play per game and report repeat rate (target < 2% outside deliberate
   revisits). All suites, ruff, mypy, build.
8. **Result note:** the cause found, before/after repeat rate per game, and how many distinct items each
   game can now produce.
