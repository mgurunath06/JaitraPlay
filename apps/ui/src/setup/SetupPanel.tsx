import { coreFetch } from "../app/coreFetch";
import { learning, type Summary as LearningSummary } from "../states/learning";
import { Gallery } from "../studio/Gallery";
import { useEffect, useState, type KeyboardEvent } from "react";
import { previewTone } from "../components/audio";
import { localVoices, preferredVoice, quietMimo, speakMimo } from "../components/mimo";
import { ModelPicker } from "./ModelPicker";
import { CameraCheck } from "./CameraCheck";
import { CameraPanel } from "../camera/CameraPanel";
import { VoiceAnswer } from "../voice/VoiceAnswer";
import { clean } from "../voice/match";
import { coreClient } from "../app/coreClient";
import { readSettings, saveSettings, type SetupSettings } from "./settings";
import type { CaptureQuality } from "../voice/record";

export function trapFocus(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "Tab") return;
  const items = event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex='0']");
  const first = items[0], last = items[items.length - 1];
  if (!first) return;
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}
const words = ["mimo", "blue", "red", "three", "elephant", "circle"];
export function SetupPanel({ onClose, onRemember }: { onRemember?: () => void; onClose: () => void }) {
  const [local, setLocal] = useState("Checking local questions...");
  const [healthFailed, setHealthFailed] = useState(false);
  const [healthAttempt, setHealthAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    async function refresh() {
      try {
        let info;
        if (window.jaitra?.localHealth) info = await window.jaitra.localHealth();
        else {
          const response = await coreFetch("/api/v1/health", { cache: "no-store", signal: controller.signal }, 5000);
          if (!response.ok) throw Error("Health check failed");
          info = (await response.json()).localProvider;
        }
        if (controller.signal.aborted) return;
        setLocal(info.status === "missing-model"
          ? "Local questions need a model. Run in PowerShell: ollama pull qwen3:1.7b"
          : `${info.model} / ${info.status} / ${Math.round(info.vramBytes / 1048576)} MiB VRAM`);
        timer = window.setTimeout(refresh, 10000);
      } catch {
        if (!controller.signal.aborted) {
          setLocal("Local questions unavailable.");
          setHealthFailed(true);
        }
      }
    }
    void refresh();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [healthAttempt]);
  const [settings, setSettings] = useState(readSettings);
  const [voices, setVoices] = useState(localVoices);
  useEffect(() => {
    const speech = window.speechSynthesis;
    const refresh = () => setVoices(localVoices());
    speech?.addEventListener?.("voiceschanged", refresh);
    refresh();
    return () => {
      speech?.removeEventListener?.("voiceschanged", refresh);
      quietMimo();
    };
  }, []);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [voiceReady, setVoiceReady] = useState(false);
  const [status, setStatus] = useState("Checking voice recognition…");
  const [voiceFailed, setVoiceFailed] = useState(false);
  const [voiceAttempt, setVoiceAttempt] = useState(0);
  const [message, setMessage] = useState("");
  const [word, setWord] = useState("blue");
  const [heard, setHeard] = useState("");
  const [success, setSuccess] = useState(false);
  const [quality, setQuality] = useState<CaptureQuality | null>(null);
  const refreshDevices = async () => {
    try { setDevices(await navigator.mediaDevices.enumerateDevices()); }
    catch { setMessage("Device list unavailable. Check microphone and camera permissions."); }
  };
  useEffect(() => {
    let active = true;
    void coreClient.getSnapshot().then(snapshot => {
      if (!active) return;
      const ready = snapshot.payload.capabilities.voice === "AVAILABLE";
      setVoiceReady(ready); setStatus(ready ? "Microphone recognition is ready." : "Voice recognition is off. Install the speech model and restart the app.");
    }).catch(() => { if (active) { setStatus("Could not check voice recognition."); setVoiceFailed(true); } });
    if (navigator.mediaDevices?.enumerateDevices) void navigator.mediaDevices.enumerateDevices().then(items => { if (active) setDevices(items); }).catch(() => {});
    return () => { active = false; };
  }, [voiceAttempt]);
  const [fullscreen, setFullscreen] = useState<boolean>();
  useEffect(() => { void window.jaitra?.fullscreen?.().then(setFullscreen).catch(() => setMessage("Could not read window mode.")); }, []);
  const update = (next: SetupSettings) => {
    try { saveSettings(next); setSettings(next); setMessage("Saved on this device."); }
    catch { setMessage("Could not save setup. Check available storage and try again."); }
  };
  return <div className="setup-overlay">
    <section className="setup-panel" role="dialog" aria-modal="true" aria-labelledby="setup-title" onKeyDown={trapFocus}>
      <header className="setup-header"><div><p className="eyebrow">Quick device check</p><h1 id="setup-title">Voice & camera setup</h1></div><button autoFocus className="back-button" onClick={onClose}>Done</button></header>
      <p>Choose each device and test it once. Audio is captured briefly for local recognition and is not saved. Saved corrections teach word matching, not a new voice model.</p>
      {fullscreen !== undefined && <button className="secondary-button" onClick={() => {
        void window.jaitra?.fullscreen?.(!fullscreen).then(setFullscreen).catch(() => setMessage("Could not change window mode."));
      }}>{fullscreen ? "Switch to windowed" : "Switch to fullscreen"}</button>}
      <label><input type="checkbox" checked={!!settings.reducedMotion} onChange={event => update({ ...settings, reducedMotion: event.target.checked })} /> Reduce island and driving motion</label>
      <section className="weekly-focus" aria-label="Sound">
        <h2>Sound and Mimo's voice</h2>
        <label>Volume limit {Math.round((settings.volumeCap ?? .7) * 100)}%
          <input type="range" min="0" max="100" value={Math.round((settings.volumeCap ?? .7) * 100)}
            onChange={event => { quietMimo(); update({ ...settings, volumeCap: event.target.valueAsNumber / 100 }); }} />
        </label>
        <button onClick={previewTone}>Test sound</button>
        {voices.length ? <>
          <label>Mimo's voice
            <select value={preferredVoice(voices, settings.voiceURI)?.voiceURI}
              onChange={event => { quietMimo(); update({ ...settings, voiceURI: event.target.value }); }}>
              {voices.map(v => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
            </select>
          </label>
          <button onClick={() => speakMimo("Hello! I am Mimo. Let's play!")}>Preview voice</button>
        </> : <p>No local speech voices available. Tap to play as usual.</p>}
      </section>
      <label><input type="checkbox" checked={!!settings.reducedMotion} onChange={event => update({ ...settings, reducedMotion: event.target.checked })} /> Reduce island motion</label>
      <section className="weekly-focus"><h2>Road Trip and Jaitra Express</h2>
        <label><input type="checkbox" checked={!!settings.bigKid} onChange={e => update({...settings,bigKid:e.target.checked})}/> Big kid · less assist and push hands forward to go</label>
        <label><input type="checkbox" checked={!!settings.headSteer} onChange={e => update({...settings,headSteer:e.target.checked})}/> Steer by head tilt in desk mode</label>
        <label>Session minutes <input type="number" min="1" max="60" value={settings.roadMinutes ?? 15} onChange={e => update({...settings,roadMinutes:e.target.valueAsNumber})}/></label>
      </section>
      <Learning />
      <section className="weekly-focus"><h2>Local AI questions</h2><p>{local} {healthFailed && <button onClick={() => {
        setHealthFailed(false); setLocal("Checking local questions…"); setHealthAttempt(attempt => attempt + 1);
      }}>Try again</button>}</p></section>
      <section className="weekly-focus" aria-labelledby="weekly-focus-title"><h2 id="weekly-focus-title">This week at school</h2><p>Enter the letters, sounds or short words Bhavan is teaching. Literacy games will put these first.</p><label>Weekly literacy focus <input value={settings.weeklyFocus ?? ""} maxLength={80} placeholder="e.g. b, m, at, in" onChange={event => update({ ...settings, weeklyFocus: event.target.value })} /></label></section>
      <div className="setup-columns">
        <section aria-labelledby="voice-setup-title">
          <h2 id="voice-setup-title">1. Test the microphone (optional beta)</h2>
          <p>{status} {voiceFailed && <button onClick={() => {
            setVoiceFailed(false); setStatus("Checking voice recognition…"); setVoiceAttempt(attempt => attempt + 1);
          }}>Try again</button>}</p>
          <label>Microphone <select value={settings.microphoneId} onChange={event => { update({ ...settings, microphoneId: event.target.value }); setHeard(""); setSuccess(false); setQuality(null); }}><option value="">System default</option>{devices.filter(d => d.kind === "audioinput" && d.deviceId).map((device, i) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Microphone ${i + 1}`}</option>)}</select></label>
          <label className="microphone-processing"><input type="checkbox" checked={settings.microphoneProcessing === true} onChange={event => { update({ ...settings, microphoneProcessing: event.target.checked }); setQuality(null); }} /> Browser noise cleanup (try off for EMEET speakerphones)</label>
          <p>Use the input meter to check that sound reaches the app. If it stays low, check the selected input and Windows input volume. The app removes low rumble and normalises speech for recognition; try both browser cleanup settings because the EMEET may already process sound.</p>
          <label>Test word <select value={word} onChange={event => { setWord(event.target.value); setHeard(""); setSuccess(false); }}>{words.map(w => <option key={w} value={w}>{w === "mimo" ? "Mimo" : w}</option>)}</select></label>
          <p className="practice-prompt">Press the microphone and say <strong>{word === "mimo" ? "Mimo" : word}</strong> once.</p>
          {voiceReady && <VoiceAnswer key={`${word}-${settings.microphoneId}-${settings.microphoneProcessing}`} constrainRecognition={false} useCorrections={false} choices={[{ value: word === "three" ? "3" : word, label: word, color: null }]} onTranscript={text => { setHeard(text); setSuccess(false); void refreshDevices(); }} onQuality={setQuality} onAnswer={() => setSuccess(true)} />}
          {quality && <p className="microphone-quality" role="status"><strong>Last recording:</strong> channel {quality.selectedChannel} of {quality.channels}; SNR {quality.snrDb.toFixed(1)} dB; speech {Math.round(quality.speechDurationMs)} ms; clipping {quality.clippedPercent.toFixed(2)}%; gain {quality.gain.toFixed(1)}×. {quality.message}</p>}
          {success && <p className="device-success" role="status">✓ Voice recognised correctly.</p>}
          {heard && !success && <div className="teach-word"><p>Heard “{heard}”. If the child really said “{word}”, save this correction.</p><button disabled={!clean(heard) || clean(heard).length > 80 || (words.includes(clean(heard)) && clean(heard) !== word)} onClick={() => {
            update({ ...settings, voiceAliases: { ...settings.voiceAliases, [clean(heard)]: word === "three" ? "3" : word } });
            setHeard("");
          }}>Save correction</button></div>}
          {Object.keys(settings.voiceAliases).length > 0 && <button onClick={() => update({ ...settings, voiceAliases: {} })}>Clear {Object.keys(settings.voiceAliases).length} saved voice fixes</button>}
        </section>
        <section><h2>Local drawings</h2><Gallery manage /></section>
        <section aria-labelledby="camera-setup-title">
          <h2 id="camera-setup-title">2. Test the camera</h2>
          <label>Camera <select value={settings.cameraId} onChange={event => update({ ...settings, cameraId: event.target.value, zones: [] })}><option value="">System default</option>{devices.filter(d => d.kind === "videoinput" && d.deviceId).map((device, i) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Camera ${i + 1}`}</option>)}</select></label>
          <label><input type="checkbox" checked={!!settings.roomMode} onChange={event => update({...settings, roomMode:event.target.checked})} /> Default to room mode (large controls and 1280 px camera). Leave off for desk mode.</label>
          <label><input type="checkbox" checked={settings.activePlay !== false} onChange={event => update({...settings, activePlay:event.target.checked})} /> Active play — smiles and movement earn bonus stickers</label>
          <label><input type="checkbox" disabled={settings.activePlay === false} checked={!!settings.extraPlayCamera} onChange={event => update({...settings, extraPlayCamera:event.target.checked})} /> Start the camera in other games too (including Loco Pilot)</label>
          <label><input type="checkbox" checked={!!settings.cameraHud} onChange={event => update({...settings, cameraHud:event.target.checked})} /> Camera debug HUD</label>
          {onRemember && <button onClick={onRemember}>Remember people</button>}
          <CameraCheck id={settings.cameraId} />
          <p>Press Test camera, stand in the frame, and raise one hand.</p>
          <CameraPanel settings={settings} simple onZones={zones => update({ ...settings, zones })} onStarted={() => void refreshDevices()} />
        </section>
      </div>
      <footer><button onClick={() => void refreshDevices()}>Refresh device list</button><span role="status">{message}</span></footer>
    </section>
  </div>;
}

function Learning() {
  const [stats,setStats] = useState<LearningSummary>();
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const [failed,setFailed] = useState<"load" | "reset">();
  async function load() {
    setFailed(undefined);
    setMessage("");
    try { setStats(await learning()); }
    catch { setMessage("Learning history unavailable."); setFailed("load"); }
  }
  useEffect(() => { void load(); },[]);
  async function reset() {
    if (!window.confirm("Back up and reset learning history for this child?")) return;
    setFailed(undefined);
    setMessage("");
    setBusy(true);
    try {
      setStats(await learning("DELETE"));
      setMessage("History backed up and reset.");
    } catch { setMessage("Could not confirm the reset."); setFailed("reset"); }
    finally { setBusy(false); }
  }
  return <section className="weekly-focus"><h2>Learning</h2>
    <ModelPicker />
    {stats && <p>{stats.fresh} fresh items today · {stats.rate}% repeat rate (practice excluded)</p>}
    <button type="button" disabled={busy || !stats} onClick={reset}>Reset what he has seen</button>
    <p role="status">{message} {failed && <button disabled={busy} onClick={() => void (failed === "reset" ? reset() : load())}>Try again</button>}</p>
  </section>;
}
