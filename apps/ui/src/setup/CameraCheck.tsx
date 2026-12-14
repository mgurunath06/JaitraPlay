import { useEffect, useState } from "react";
import { camera } from "../road/camera";
import { Driver } from "../road/drive";
import { speakMimo } from "../components/mimo";
import { tuning, type Report, type Summary } from "../camera/tuning";
import type { Mood } from "../camera/facePipeline";

const prompts = [
  ["\u{1f44d}", "Show me thumbs up!"],
  ["\u270b", "Show me your open palm!"],
  ["\u270a\u{1f6de}\u270a", "Hold your wheel with both hands and turn!"],
  ["\u{1f604}", "Give me a big smile!"],
  ["\u{1f62e}", "Open your mouth wide!"],
];

export function assess(report: Report, delays: number[]): Report {
  const sorted = [...delays].sort((a, b) => a - b);
  const percentile = (q: number) => sorted[Math.ceil(q * sorted.length) - 1] ?? null;
  const p95 = percentile(0.95);
  const fps = Math.min(report.camera, report.face, report.hands, report.landmarker);
  const status =
    !fps || !report.matched
      ? "fail"
      : fps < 15 || report.matched < 5 || p95 === null || p95 > 150
        ? "warn"
        : "pass";
  return { ...report, p50: percentile(0.5), p95, status };
}

function Results({ r }: { r: Report }) {
  return (
    <div role="status">
      <strong>
        {r.status.toUpperCase()} {r.matched}/5
      </strong>
      <p>
        Camera {r.camera} fps / Face {r.face} fps ({r.faceDevice}) / Hands {r.hands} fps ({r.handsDevice}) /
        Face Landmarker {r.landmarker} fps ({r.landmarkerDevice})
      </p>
      <p>
        Frame to feedback p50 {r.p50 ?? "n/a"} / p95 {r.p95 ?? "n/a"} ms
      </p>
      {r.status !== "pass" && (
        <p>
          {!r.camera
            ? "Close other camera apps and check permissions."
            : "Face a light and move close enough to see both hands and your face. Try again."}
        </p>
      )}
    </div>
  );
}

export function CameraCheck({ id }: { id: string }) {
  const [running, run] = useState(false);
  const [step, setStep] = useState(0);
  const [hit, show] = useState(false);
  const [summary, setSummary] = useState<Summary>();
  const [error, message] = useState("");
  const [result, setResult] = useState<Report>();
  const [emotion, setEmotion] = useState<Mood>();
  useEffect(() => {
    let live = true;
    void tuning("GET")
      .then((data) => {
        if (live) setSummary(data);
      })
      .catch(() => {
        if (live) message("Summary unavailable.");
      });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!running) return;
    const driver = new Driver();
    const start = performance.now();
    const report: Report = {
      camera: 0,
      face: 0,
      hands: 0,
      landmarker: 0,
      faceDevice: "offline",
      handsDevice: "offline",
      landmarkerDevice: "offline",
      p50: null,
      p95: null,
      matched: 0,
      status: "fail",
    };
    let index = -1,
      ended = false,
      firstFrame = -1,
      firstTime = 0,
      active = false;
    const delays: number[] = [];
    const matched = new Set<number>();
    function guide() {
      const next = Math.min(4, Math.floor((performance.now() - start) / 6000));
      if (next === index) return;
      index = next;
      setStep(index);
      active = false;
      show(false);
      speakMimo(prompts[index][1]);
    }
    guide();
    const timer = setInterval(guide, 100);
    const stop = camera(
      id,
      false,
      (s, t) => {
        if (ended) return;
        report.face++;
        report.hands += Number(!!s.handsRan);
        report.landmarker += Number(!!s.landmarkerRan);
        report.faceDevice = s.faceDevice ?? "offline";
        report.handsDevice = s.handBackend ?? "offline";
        report.landmarkerDevice = s.backend ?? "offline";
        const state = driver.read(s, t, false, false, false);
        const found = [state.go, state.stop, state.wheel && !!state.steer, state.smile, driver.mouth][index];
        if (t < start + index * 6000) return;
        if (found && !active) {
          matched.add(index);
          show(true);
          requestAnimationFrame(() => {
            if (!ended) delays.push(Math.round(performance.now() - t));
          });
        }
        if (!found && active) show(false);
        active = found;
      },
      (on) => {
        if (!on && !ended) finish(true);
      },
      (count, t) => {
        if (firstFrame < 0) {
          firstFrame = count;
          firstTime = t;
        }
        if (t > firstTime) report.camera = Math.round((1000 * (count - firstFrame)) / (t - firstTime));
      },
      undefined,
      (faces) => {
        const matches=faces.filter(f=>f.personId==="jaitra");
        setEmotion(matches.length===1 ? matches[0].emotion : undefined);
      },
    );
    const timeout = setTimeout(() => finish(false), 30000);
    function cleanup() {
      ended = true;
      clearInterval(timer);
      clearTimeout(timeout);
      stop();
    }
    function finish(failed: boolean) {
      if (ended) return;
      cleanup();
      const seconds = Math.max(0.1, (performance.now() - start) / 1000);
      for (const key of ["face", "hands", "landmarker"] as const)
        report[key] = Math.round((report[key] * 10) / seconds) / 10;
      report.matched = matched.size;
      const data = assess(report, delays);
      if (failed) data.status = "fail";
      setResult(data);
      run(false);
      void tuning("POST", data).catch(() => message("Could not save camera check."));
    }
    return () => {
      if (!ended) cleanup();
    };
  }, [running, id]);
  const report = result ?? summary?.check;
  return (
    <div>
      <button
        type="button"
        className="secondary-button"
        style={{ minHeight: 120, minWidth: 120 }}
        onClick={() => {
          if (!running) window.dispatchEvent(new Event("jaitra:pause-camera"));
          message("");
          setEmotion(undefined);
          run(!running);
        }}
      >
        {running ? "Cancel" : "Camera check (30 s)"}
      </button>
      {running ? (
        <div aria-live="polite">
          <progress max={5} value={step + 1} />
          <div className="check-demo" style={{ fontSize: 72 }}>
            {prompts[step][0]} {hit && "\u2705"}
          </div>
          {step + 1}/5 {prompts[step][1]}
          {emotion && <p>Jaitra looks {emotion.label==="neutral" ? "calm" : emotion.label}.</p>}
        </div>
      ) : (
        report && <Results r={report} />
      )}
      <details>
        <summary>Gesture tuning (last 7 days)</summary>
        {running && emotion && <p>Expression estimate confidence {Math.round(emotion.confidence*100)}%</p>}
        <p>Numbers only. Median hold, wrist-to-palm length, confidence and visibility when available.</p>
        {summary?.events.map((e) => (
          <p key={e.game + e.gesture}>
            {e.game} / {e.gesture} ({e.count}) -{e.false} false triggers, {e.miss} assists. {e.hold50 ?? "-"}{" "}
            ms, {e.handPx50 ?? "-"} px,
            {e.confidence50 ?? "-"} confidence, {e.visibility50 ?? "-"} visibility
          </p>
        ))}
        {summary?.events.length === 0 && <p>No game events yet.</p>}
        <button
          type="button"
          disabled={running}
          onClick={() =>
            void tuning("DELETE")
              .then(() => {
                setSummary({ events: [], check: null });
                setResult(undefined);
                message("Cleared.");
              })
              .catch(() => message("Could not clear tuning."))
          }
        >
          Clear events and camera check
        </button>
      </details>
      {error && <p role="status">{error}</p>}
    </div>
  );
}
