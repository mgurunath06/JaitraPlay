import { useLayoutEffect, useState, type ReactNode } from "react";
import { CameraPanel } from "../camera/CameraPanel";
import { RoomContext } from "../camera/roomContext";
import type { Landmark } from "../camera/observe";
import { readSettings } from "../setup/settings";

const initial = "Try the camera to see if you’re in the picture.";

export function distanceHint(poses: Landmark[][]) {
  const pose = poses[0];
  if (!pose?.[0]) return "Stand where the camera can see you.";
  const visible = (point?: Landmark) => point && (point.visibility ?? 1) > .5 &&
    point.x > 0 && point.x < 1 && point.y > .03 && point.y < .97;
  if (![0, 27, 28].every(i => visible(pose[i]))) return "Step back a little so I can see your head and feet.";
  return Math.max(pose[27].y, pose[28].y) - pose[0].y < .35
    ? "Come a little closer." : "Great spot! I can see you from head to toe.";
}

export function RoomGame({ children, onBack }: { children: ReactNode; onBack: () => void }) {
  const [ready, setReady] = useState(false);
  const [hint, setHint] = useState(initial);
  useLayoutEffect(() => {
    document.documentElement.dataset.mode = "room";
    return () => { document.documentElement.dataset.mode = readSettings().roomMode ? "room" : "desk"; };
  }, []);
  return <RoomContext.Provider value={true}>
    {ready ? children : <section className="panel step-back">
      <h2>Step back and make space to play!</h2>
      <p aria-live="polite">{hint}</p>
      <button className="secondary-button" onClick={onBack}>Go back</button>
      <button className="primary compact" onClick={() => setReady(true)}>I’m ready</button>
      <CameraPanel simple settings={readSettings()} onStop={() => setHint(initial)}
        onPoses={poses => setHint(distanceHint(poses))} />
    </section>}
  </RoomContext.Provider>;
}
