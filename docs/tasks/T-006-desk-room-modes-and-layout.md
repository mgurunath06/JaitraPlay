# T-006 — Desk/room modes, windowing and 1440p layout

## Context
Decisions: no TV. A 27" 2560×1440 monitor, used mostly sitting at a desk with a mouse. Desk mode is the
default; room mode is used per game for full-body camera games, with a grown-up default in Setup. The app
opens fullscreen on demand with a grown-up toggle to windowed; Exit stays behind the grown-up gate.
No kiosk.

## Scope
1. **Electron:** remove forced kiosk. Fullscreen by default, with a grown-up toggle to windowed. Remember
   window bounds and display. Exit goes via the grown-up gate. Keep the navigation and permission
   restrictions.
2. **Mode framework:** a `requiresRoomMode` flag on catalog activities (Body Letters, Air Writing, Letter
   Labels, room hunts), a friendly "step back" screen with a live distance hint from the camera, a return to
   desk mode on exit, and the default mode set in grown-up settings. The camera pipeline (T-003) uses the
   desk or room recognition profile accordingly.
3. **Layout:** a `data-mode` attribute with size tokens. The desk layout is tuned for 2560×1440 at
   50–80 cm: denser hub, 48–64 px targets, readable type, 8×8 Memory comfortable, storybook text and
   picture side by side. Room mode keeps the current large sizes. Respect Windows display scaling and keep
   it responsive at 1080p.
4. **Mouse-friendly interactions:** hover states, cursor feedback and keyboard shortcuts for grown-ups.
5. UI tests for mode switching, windowing state, and layout snapshots at 1440p and 1080p. All suites.
   Report screenshots-free evidence (e.g. computed sizes) in the result note.
