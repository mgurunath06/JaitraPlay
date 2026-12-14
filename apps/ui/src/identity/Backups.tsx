import { coreFetch } from "../app/coreFetch";
import { useState } from "react";
import { HoldButton } from "../states/HoldButton";

export function Backups() {
  const [dates, setDates] = useState<string[]>();
  const [selected, select] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState<"backups" | "restore" | "export">();

  async function run(action: "backups" | "restore" | "export") {
    setBusy(true);
    setMessage("");
    setFailed(undefined);
    setConfirm(false);
    try {
      const bridge = window.jaitra?.people;
      if (action === "export") {
        if (!bridge) return setMessage("Open the desktop app to export.");
        if (await bridge(action, selected)) setMessage("Backup exported. Keep the folder private.");
        return;
      }
      const restoring = action === "restore";
      let result;
      if (bridge) result = await bridge(action, selected);
      else {
        const response = await coreFetch("/api/v1/identity/backups" + (restoring ? "/" + selected + "/restore" : ""),
          {method: restoring ? "POST" : "GET", redirect: "error"});
        if (!response.ok) throw Error();
        result = await response.json();
      }
      if (restoring) window.location.reload();
      else {
        setDates(result as string[]);
        select((result as string[])[0] ?? "");
      }
    } catch { setFailed(action); }
    finally { setBusy(false); }
  }

  return <fieldset disabled={busy}>
    <button onClick={() => dates ? setDates(undefined) : void run("backups")}>Backups</button>
    {dates && (dates.length ? <>
      <select aria-label="Backup date" value={selected} onChange={e => {select(e.target.value); setConfirm(false); setMessage(""); setFailed(undefined);}}>
        {dates.map(date => <option key={date} value={date}>{date.replace("_", " ").replace(/ (..)(..)/, " $1:$2")}</option>)}
      </select>
      <button onClick={() => void run("export")}>Export to folder…</button>
      <button onClick={() => setConfirm(true)}>Restore this backup</button>
      {confirm && <div>Restore people, face photos and progress? Current data will be backed up first.
        <HoldButton key={selected} onHeld={() => void run("restore")}>Hold 2 seconds to confirm restore</HoldButton>
        <button onClick={() => setConfirm(false)}>Cancel</button>
      </div>}
    </> : <p>No backups yet.</p>)}
    {message && <p role="status">{message}</p>}
    {failed && <p role="alert">Backup operation failed. <button onClick={() => {
      if (failed === "restore") { setFailed(undefined); setConfirm(true); }
      else void run(failed);
    }}>Try again</button></p>}
  </fieldset>;
}
