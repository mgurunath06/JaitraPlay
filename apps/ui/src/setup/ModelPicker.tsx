import { useEffect, useRef, useState } from "react";

export interface Models {
  models: Record<string, number>;
  active: string | null;
  preferred: string;
  default: string;
  maxBytes: number;
}

async function request(model?: string): Promise<Models> {
  if (window.jaitra?.aiModel) return window.jaitra.aiModel(model);
  const response = await fetch("/api/v1/ai-model", model ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model }),
  } : { cache: "no-store" });
  if (!response.ok) throw Error("Model request failed");
  return response.json();
}

export function ModelPicker() {
  const [info, setInfo] = useState<Models>();
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  function cancel() {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  }
  useEffect(() => {
    window.addEventListener("blur", cancel);
    void request().then(setInfo).catch(() => setMessage("Ollama unavailable. Using built-in questions."));
    return () => { cancel(); window.removeEventListener("blur", cancel); };
  }, []);
  function hold(name: string) {
    if (timer.current !== undefined || saving) return;
    timer.current = window.setTimeout(async () => {
      cancel();
      setSaving(true);
      try {
        setInfo(await request(name));
        setMessage("Model saved on this device.");
      } catch { setMessage("Could not save the model. Reopen Setup to refresh the list."); }
      finally { setSaving(false); }
    }, 2000);
  }
  return <section aria-label="AI model">
    <h3>AI model</h3>
    {info && <>
      <p>Active model: {info.active ?? "Built-in questions"}</p>
      {!info.models[info.default] && <p>Install the default with <code>ollama pull {info.default}</code></p>}
      <p>Hold for 2 seconds to change. Models above {info.maxBytes / 1e9} GB are disabled.</p>
      {Object.entries(info.models).map(([name, size]) =>
        <button key={name} type="button" aria-pressed={name === info.preferred}
          disabled={saving || size > info.maxBytes || size <= 0 || name === info.preferred}
          onPointerDown={event => { if (event.button === 0) hold(name); }}
          onPointerUp={cancel} onPointerLeave={cancel} onPointerCancel={cancel} onBlur={cancel}
          onKeyDown={event => {
            if (event.key === " " || event.key === "Enter") {
              event.preventDefault();
              if (!event.repeat) hold(name);
            }
          }} onKeyUp={cancel}>
          {name} ({(size / 1e9).toFixed(2)} GB){name === info.preferred && " (selected)"}
        </button>)}
    </>}
    <p role="status">{message}</p>
  </section>;
}
