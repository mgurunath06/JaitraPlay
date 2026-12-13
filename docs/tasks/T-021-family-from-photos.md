# T-021 — Add family members from photos, old albums or the live camera, with their relation to Jaitra

## Owner request (21:01)
"Either I give photos with names, or you scan some old photos and I tell you who each person is. Or, on
the live camera during setup, I name not just Jaitra but other people and their relation with Jaitra.
All this should be possible."

## Context
- T-018a added "+ Name" on live Unknown boxes (name + relationship). T-020 adds the self-learning face album,
  T-020b adds backups and stores aligned crops. Build on those, same people store and same ArcFace model.
- Everything stays on the PC. No network, no cloud photo services.

## Scope
1. **Relationship to Jaitra (shared by all three ways):** a picture-friendly picker with
   Mother, Father, Sister, Brother, Grandmother, Grandfather, Aunt, Uncle, Cousin, Friend, Teacher,
   Helper / Nanny, Driver, Other (type it). Grandparents, aunts and uncles can have an optional side.
   Store `relationship` + an optional nickname Jaitra uses ("Gran"). Jaitra stays the main player.
   Migrate existing values (`father`, `other`) without changing ids or embeddings.
2. **Way 1 — "Add from photos" for one person:** Setup → Remember people → Add person → From photos.
   Pick one or more image files (jpg/png/heic/webp). Detect faces in each; if a photo has several faces,
   show them and let the owner tap the right one. Align, quality-check, and save crops + embeddings
   (cap ~20 best, diverse). Show "this photo was skipped: face too small / blurry" in pictures.
   Also support a folder layout: `People\<Name> (<relation>)\*.jpg` imported in one go.
3. **Way 2 — "Find people in my old photos":** owner picks a folder (never scan the whole drive; only the
   chosen folder and its subfolders, with a file-count preview and a Cancel button).
   - Runs at low priority on the GPU in the background, resumable, skips files already done.
   - Detects all faces, embeds them, and **clusters** them (e.g. agglomerative / DBSCAN on cosine
     distance, threshold from validation). Show clusters biggest first as face grids:
     "Who is this?" → pick an existing person or type a new name + relation, "Not one person" (split),
     "Same as…" (merge), or "Skip / don't remember".
   - Faces that match an existing person strongly are pre-suggested ("Looks like Jaitra — 23 photos, yes?").
   - Only confirmed clusters are added. Unconfirmed face data is kept only for this import session and
     deleted when the owner finishes or cancels. Original photos are never moved, renamed or modified.
   - Childhood photos of Jaitra: add them, tagged with the photo date (EXIF), and let the matcher prefer
     recent views (he changes as he grows); anchors from enrollment stay.
4. **Way 3 — live camera, extended:** the "+ Name" panel uses the same relation picker, can pick an existing
   person ("Add more views of Mum"), and works for several people in view at once (name each box).
5. **People list:** each person card shows face thumbnail, name, relation to Jaitra, how many views,
   coverage by angle, and actions Rename, Change relation, Add photos, Merge with…, Forget (2-second hold,
   backup first per T-020b).
6. **Safety:** imported photos of other people never feed T-020's auto-learning for Jaitra; a face can
   belong to only one person; the margin rule still applies between people (siblings/cousins who look alike:
   if two people are too close, warn the owner and require more views).
7. **Tests (temp dirs, synthetic or generated faces only):** relation migration, multi-face photo selection,
   folder-layout import, clustering + merge/split/skip, pre-suggest existing person, cancel/resume,
   originals untouched, unconfirmed data deleted, too-similar-people warning. All suites, ruff, mypy, build.
8. **Result note:** how the owner adds people each of the three ways, in plain words, plus timing for a
   1,000-photo folder on the RTX 3050.
