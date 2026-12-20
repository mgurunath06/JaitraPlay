import { HoldButton } from "../states/HoldButton";
import { warmFaces } from "../camera/facePipeline";
import { useCallback, useEffect, useRef, useState } from "react";
import type { StateSnapshot } from "../../../../packages/contracts/src";
import { reactMimo } from "../components/mimo";
import { Companion } from "../components/Companion";
import { flushLearning } from "../states/learning";
import { Hub } from "../states/Hub";
import { Recovery } from "../states/Recovery";
import { SetupPanel } from "../setup/SetupPanel";
import { CameraPanel } from "../camera/CameraPanel";
import { IdentityRoom } from "../identity/IdentityRoom";
import { readSettings } from "../setup/settings";
import { coreClient } from "./coreClient";
import { onCoreRetry } from "./coreFetch";
import jaitraLabsLogo from "../../../../docs/jl logo.jpg";

const RETRY_MILLISECONDS = 2000;
const SPLASH_MILLISECONDS = 1600;

function CoreWakeStatus() {
  const [browserRetry, setBrowserRetry] = useState(false);
  const [desktopRetry, setDesktopRetry] = useState(false);
  useEffect(() => onCoreRetry(setBrowserRetry), []);
  useEffect(() => window.jaitra?.onCoreRetry?.(setDesktopRetry), []);
  return browserRetry || desktopRetry
    ? <p className="core-wake-status" aria-live="polite">Mimo is waking up…</p>
    : null;
}

export function App() {
  useEffect(() => window.jaitra?.beforeUpdate?.(flushLearning), []);
  useEffect(() => {
    if (!window.requestIdleCallback) return;
    const id = window.requestIdleCallback(() => warmFaces(!readSettings().roomMode), {timeout: 3000});
    return () => window.cancelIdleCallback(id);
  }, []);
  const [splashVisible, setSplashVisible] = useState(location.hash !== "#updated");
  const [playing, setPlaying] = useState(false);
  const [homeRequest, setHomeRequest] = useState(0);
  const [confirmExit, setConfirmExit] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [unlockSetup, setUnlockSetup] = useState(false);
  useEffect(() => {
    const syncMode = () => { document.documentElement.dataset.mode = readSettings().roomMode ? "room" : "desk"; };
    syncMode();
    window.addEventListener("jaitra:settings-changed", syncMode);
    return () => window.removeEventListener("jaitra:settings-changed", syncMode);
  }, []);
  useEffect(() => window.jaitra?.onExitRequest?.(() => {
    setUnlockSetup(false);
    setSetupOpen(false);
    setConfirmExit(true);
  }), []);
  const [cameraView, setCameraView] = useState(false);
  const [adult,setAdult] = useState(false);
  const [identityOpen, setIdentityOpen] = useState(false);
  useEffect(() => {
    let lastSent = 0;
    const active = () => {
      const now = Date.now();
      if (now - lastSent < 60000) return;
      lastSent = now;
      void coreClient.noteActivity().catch(() => undefined);
    };
    window.addEventListener("pointerdown", active);
    window.addEventListener("keydown", active);
    return () => { window.removeEventListener("pointerdown", active); window.removeEventListener("keydown", active); };
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => setSplashVisible(false), SPLASH_MILLISECONDS);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (setupOpen || unlockSetup || confirmExit) {
      window.dispatchEvent(new Event("jaitra:pause-voice"));
      window.dispatchEvent(new Event("jaitra:pause-camera"));
    }
  }, [setupOpen, unlockSetup, confirmExit]);
  const [closed, setClosed] = useState(false);
  useEffect(() => { if (confirmExit) window.dispatchEvent(new Event("jaitra:pause-voice")); }, [confirmExit]);
  const [exitError, setExitError] = useState(false);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.ctrlKey && event.shiftKey && !event.repeat) {
        if (event.code === "KeyQ") { setSetupOpen(false); setUnlockSetup(false); setConfirmExit(true); }
        if (event.code === "KeyS" && !playing && !confirmExit && !setupOpen) { setCameraView(false); setUnlockSetup(true); }
      }
      if (event.key === "Escape") {
        if (unlockSetup) { setUnlockSetup(false); return; }
        if (confirmExit) { setConfirmExit(false); return; }
        if (setupOpen) setSetupOpen(false);
        else if (playing) setHomeRequest(value => value + 1);
        else setConfirmExit((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setupOpen, playing, confirmExit, unlockSetup]);
  const quit = async () => {
    try {
      if (window.jaitra) await window.jaitra.quit();
      else { setClosed(true); setConfirmExit(false); }
    } catch { setExitError(true); }
  };
  if (closed) return <><img className="persistent-brand" src={jaitraLabsLogo} alt="Jaitra Labs" /><main className="stage"><section className="panel"><h1>See you next time!</h1><p>You can close this browser tab.</p><button className="primary" onClick={() => setClosed(false)}>Play again</button></section></main></>;
  return <>
    <img className={`persistent-brand ${playing ? "persistent-brand-playing" : ""}`} src={jaitraLabsLogo} alt="Jaitra Labs" />
    {!playing && <nav className="app-controls" aria-label="App controls" inert={setupOpen || unlockSetup || confirmExit || undefined}>
      <button onClick={() => { setCameraView(false); setUnlockSetup(true); }} title="Ctrl+Shift+S">Setup</button>
      <button onClick={() => setCameraView(value => !value)}>{cameraView ? "Hide camera view" : "Camera view"}</button>
      <button onClick={() => { setAdult(false); setIdentityOpen(v => !v); setCameraView(false); }}>Remember people</button>
      <button title="Ctrl+Shift+Q" onClick={() => setConfirmExit(true)}>Exit app</button>
    </nav>}
    <IdentityRoom adult={adult} open={identityOpen && !playing && !setupOpen && !unlockSetup && !confirmExit && !cameraView} paused={setupOpen || unlockSetup || confirmExit || cameraView} quiet={playing} onClose={() => setIdentityOpen(false)} />
    {setupOpen && <SetupPanel onRemember={() => { setSetupOpen(false); setAdult(true); setIdentityOpen(true); }} onClose={() => setSetupOpen(false)} />}
    {cameraView && !playing && !setupOpen && !unlockSetup && !confirmExit && <aside className="play-camera"><CameraPanel settings={readSettings()} /></aside>}
    <div inert={confirmExit || unlockSetup || setupOpen || undefined}><ChildApp onPlayingChange={setPlaying} homeRequest={homeRequest} /></div>
    <CoreWakeStatus />
    {(confirmExit || unlockSetup) && <div className="exit-overlay">
      <section className="panel exit-dialog" role="alertdialog" aria-modal="true" aria-labelledby="exit-title" onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const buttons = event.currentTarget.querySelectorAll("button");
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }}>
        <h1 id="exit-title">{unlockSetup ? "Grown-up setup" : "Finished playing?"}</h1>
        <p>Grown-ups, hold the button for two seconds with the mouse or Enter.</p>
        {exitError && <p role="alert">Could not close the app. Please try again.</p>}
        <button className="primary" autoFocus onClick={() => { setConfirmExit(false); setUnlockSetup(false); }}>Keep playing</button>
        <HoldButton className="back-button" onHeld={() => {
          if (unlockSetup) { setUnlockSetup(false); setSetupOpen(true); }
          else void quit();
        }}>{unlockSetup ? "Open setup" : "Exit now"}</HoldButton>
      </section>
    </div>}
    {splashVisible && <div className="brand-splash">
      <img src={jaitraLabsLogo} alt="" />
    </div>}
  </>;
}

function ChildApp({ onPlayingChange, homeRequest }: { onPlayingChange: (playing: boolean) => void; homeRequest: number }) {
  const [snapshot, setSnapshot] = useState<StateSnapshot | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [storyReading, setStoryReading] = useState(false);
  const [failedCommand, setFailedCommand] = useState<"BEGIN_INTERACTION" | "WELCOME_COMPLETE">();
  const [commandPending, setCommandPending] = useState(false);
  const remoteState = useRef<StateSnapshot["payload"]["appState"] | undefined>(undefined);
  const pendingSnapshot = useRef<Promise<void> | null>(null);

  const refresh = useCallback(() => {
    if (pendingSnapshot.current) return pendingSnapshot.current;
    setRecovering(false);
    pendingSnapshot.current = coreClient.getSnapshot().then(next => {
      remoteState.current = next.payload.appState;
      setSnapshot(previous => {
        const state = previous?.payload.appState;
        const incoming = next.payload.appState;
        // Core starts at IDLE after a restart. Keep the renderer's navigation and game state.
        if (!state && location.hash === "#updated" && (incoming === "IDLE" || incoming === "WELCOME")) {
          return { ...next, payload: { ...next.payload, appState: "HUB" } };
        }
        if (state === "HUB" || (state === "WELCOME" && incoming !== "HUB")) {
          return { ...next, payload: { ...next.payload, appState: state } };
        }
        return next;
      });
      setRecovering(next.payload.appState === "RECOVERY");
    }).catch(() => {
      setRecovering(true);
    }).finally(() => {
      pendingSnapshot.current = null;
    });
    return pendingSnapshot.current;
  }, []);

  useEffect(() => {
    if (recovering) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), RETRY_MILLISECONDS);
    return () => window.clearInterval(timer);
  }, [recovering, refresh]);

  const command = async (type: "BEGIN_INTERACTION" | "WELCOME_COMPLETE") => {
    setFailedCommand(undefined);
    setCommandPending(true);
    try {
      reactMimo("greeting");
      if (type === "WELCOME_COMPLETE" && remoteState.current === "IDLE") {
        await coreClient.sendCommand("BEGIN_INTERACTION");
      }
      await coreClient.sendCommand(type);
      if (pendingSnapshot.current) await pendingSnapshot.current;
      await refresh();
    } catch {
      setFailedCommand(type);
    } finally { setCommandPending(false); }
  };

  if (!snapshot || snapshot.payload.appState === "RECOVERY") {
    return recovering ? <Recovery onRetry={() => void refresh()} /> : <Recovery message="Mimo is waking up…" />;
  }

  const { appState, childDisplayName, companionName, activities } = snapshot.payload;
  return (
    <main className={`stage ${appState === "HUB" ? "stage-hub" : ""} ${storyReading ? "stage-storybook-reading" : ""}`}>
      {(recovering || failedCommand) && <div className="core-wake-status" role="alert">
        {failedCommand ? "Mimo could not continue." : "Mimo could not reconnect."}{" "}
        <button onClick={() => void (failedCommand ? command(failedCommand) : refresh())}>Try again</button>
      </div>}
      {!storyReading && <Companion name={companionName} />}
      {appState === "IDLE" && (
        <section className="panel" aria-labelledby="welcome-title">
          <p className="eyebrow">Hello, {childDisplayName}!</p>
          <h1 id="welcome-title">Ready to play?</h1>
          <button className="primary" disabled={commandPending} onClick={() => void command("BEGIN_INTERACTION")}>
            Let’s play
          </button>
        </section>
      )}
      {appState === "WELCOME" && (
        <section className="panel" aria-labelledby="hello-title">
          <p className="eyebrow">I’m {companionName}</p>
          <h1 id="hello-title">Let’s find something fun!</h1>
          <button className="primary" disabled={commandPending} onClick={() => void command("WELCOME_COMPLETE")}>
            Show my games
          </button>
        </section>
      )}
      {appState === "HUB" && <Hub onPlayingChange={onPlayingChange} onStoryReadingChange={setStoryReading} homeRequest={homeRequest} activities={activities} voiceAvailable={snapshot.payload.capabilities.voice === "AVAILABLE"} />}
    </main>
  );
}
