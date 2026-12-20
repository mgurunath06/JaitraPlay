import { useEffect, useState } from "react";
import { camera } from "../road/camera";
import { reactMimo } from "../components/mimo";
import type { SetupSettings } from "../setup/settings";
import { cameraBusy, beginEngagement, endEngagement } from "./engagement";

export function ActivePlay({ settings }: { settings: SetupSettings }) {
  const [on, indicate] = useState(false);
  useEffect(() => {
    const signal = beginEngagement();
    let soft = false;
    function soften(value: boolean) {
      if (soft === value) return;
      soft = value;
      window.dispatchEvent(new CustomEvent("jaitra:coast", { detail: value }));
    }
    function tap() {
      signal.tap(performance.now());
      soften(false);
    }
    let close: (() => void) | undefined;
    function release() { close?.(); close = undefined; }
    const timer = window.setTimeout(() => {
      if (!cameraBusy() && settings.extraPlayCamera && navigator.mediaDevices)
        close = camera(settings.cameraId, true, () => {}, indicate, undefined, "pose", undefined, true);
    }, 1200);
    const tick = window.setInterval(() => {
      const state = signal.read(performance.now());
      soften(state.soft);
      if (state.bonus) window.dispatchEvent(new Event("jaitra:active-bonus"));
      else if (state.react) reactMimo("encourage");
    }, 250);
    window.addEventListener("pointerdown", tap, true);
    window.addEventListener("keydown", tap, true);
    window.addEventListener("jaitra:game-camera", release);
    return () => {
      clearTimeout(timer);
      clearInterval(tick);
      window.removeEventListener("pointerdown", tap, true);
      window.removeEventListener("keydown", tap, true);
      window.removeEventListener("jaitra:game-camera", release);
      release();
      endEngagement();
      soften(false);
    };
  }, [settings]);
  return on ? <span aria-label="Active play camera on" style={{position:"fixed",left:12,bottom:12,zIndex:1000,pointerEvents:"none"}}>🟢 📷</span> : null;
}
