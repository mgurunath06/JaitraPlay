# T-018a — Fix enrollment and name people straight from the live box (TOP PRIORITY)

## Owner report (18:29, live test on the PC)
"Enroll Jaitra isn't working. It shows a rectangle with Unknown. I should be able to name the person there
itself."

## Scope
1. **Diagnose the enrollment failure from real evidence.** Read the newest run folder named in
   `%LOCALAPPDATA%\JaitraPlay\logs\latest-run` (core.err.log, ui.log, ui.err.log, startup.log), the people
   store, and the T-002/T-003 enrollment code path (UI auto-capture → crops → `POST
   /api/v1/identity/people/{id}/enroll` → ArcFace embeddings → `embed` matching). Likely suspects: the
   legacy face-api profile not migrating, crops not being sent or rejected, a CUDA/ONNX provider not loading
   in the user's real environment (not your sandbox), the model file path under %LOCALAPPDATA%, or the
   accept threshold being too strict for real camera crops. Fix the root cause and add a regression test.
2. **Name a person from the live view (new UX, Setup → Remember people and Camera view):**
   - Every **Unknown** box shows a small "+ Name" badge. Clicking or tapping it (grown-up context, or a
     2-second hold in child screens) opens a big panel: "Who is this?" with a name field, quick picks
     (Jaitra, Mum, Dad, Grandma, Grandpa, Friend) and a relationship.
   - On save, the app **auto-captures 6–8 good crops of that same tracked face** over the next few seconds,
     with a progress ring on the box ("Look at Mimo… turn a little…"), enrolls them, and the box turns green
     with the name immediately.
   - A named box offers "Rename", "Add more views" (improves accuracy), and "Forget this person".
   - It supports several family members, and Jaitra is marked as the main player.
   - It keeps working even if the person moves slightly; it cancels cleanly if the face is lost, with a
     friendly retry message.
3. **Make recognition forgiving for a real home camera:** after enrollment, verify on live frames that the
   same person reaches "accept" within about 1 s. If not, adjust per-person thresholds using the enrollment
   crops themselves (leave-one-out similarity) and keep the margin rule. Log similarity numbers (not images)
   to the tuning log.
4. Tests for migration, enroll API, name-from-box flow, rename/forget, and threshold adaptation. All suites.
5. Result note: the root cause found, in one plain sentence, and how the owner names a person.
