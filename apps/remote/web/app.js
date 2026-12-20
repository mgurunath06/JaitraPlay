/* JaitraPC Remote dashboard — vanilla JS, no external assets. */
"use strict";

const $ = (s, el = document) => el.querySelector(s);
const main = $("#main");
let current = "home";
let timers = [];
let sockets = [];

// ------------------------------------------------------------------ helpers

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

function toast(msg, bad = false) {
  const t = $("#toast");
  t.textContent = typeof msg === "string" ? msg : JSON.stringify(msg);
  t.className = "toast" + (bad ? " bad" : "");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add("hidden"), bad ? 7000 : 3500);
}

async function api(path, opts = {}) {
  const init = { credentials: "same-origin", headers: {}, ...opts };
  if (opts.body && !(opts.body instanceof FormData)) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(opts.body);
    init.method = init.method || "POST";
  }
  const r = await fetch(path, init);
  if (r.status === 401) { showLock(); throw new Error("locked"); }
  let data;
  try { data = await r.json(); } catch { data = {}; }
  if (!r.ok) throw new Error(data.error || r.statusText);
  return data;
}

const post = (path, body = {}) => api(path, { method: "POST", body });

async function act(label, fn, confirmText) {
  if (confirmText && !confirm(confirmText)) return;
  try {
    const res = await fn();
    const msg = res && (res.result ?? res.name ?? res);
    toast(typeof msg === "string" ? msg : `${label}: done`);
    return res;
  } catch (e) { if (e.message !== "locked") toast(`${label}: ${e.message}`, true); }
}

function fmtBytes(n) {
  if (n == null) return "";
  const u = ["B", "KB", "MB", "GB", "TB"]; let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(n >= 10 || i === 0 ? 0 : 1)} ${u[i]}`;
}
function fmtDur(s) {
  s = Math.floor(s); const d = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${hh}h` : hh ? `${hh}h ${m}m` : `${m}m`;
}
const fmtTime = (t) => t ? new Date(t * 1000).toLocaleString() : "";
function bar(pct, hot = 85) {
  return h("div", { class: "bar" + (pct >= hot ? " hot" : "") }, h("i", { style: `width:${Math.min(100, pct || 0)}%` }));
}
function card(title, ...kids) { return h("div", { class: "card" }, h("h3", {}, title), ...kids); }
function kv(pairs) {
  return h("div", { class: "kv" }, pairs.filter(Boolean).flatMap(([k, v]) => [h("b", {}, k), h("span", {}, v ?? "")]));
}
function loading(text = "Loading…") { return h("p", { class: "muted" }, text); }

/** Sortable, filterable table. cols: [{k, label, fmt?, wrap?}], actions: row => [buttons] */
function table(rows, cols, actions, { filter = true } = {}) {
  const wrap = h("div");
  let sortKey = null, asc = true, q = "";
  const input = filter ? h("input", { placeholder: "Filter…", oninput: (e) => { q = e.target.value.toLowerCase(); draw(); } }) : null;
  const box = h("div", { class: "table-wrap" });
  function draw() {
    let data = rows.filter((r) => !q || JSON.stringify(r).toLowerCase().includes(q));
    if (sortKey) data = [...data].sort((a, b) => {
      const x = a[sortKey], y = b[sortKey];
      return (x > y ? 1 : x < y ? -1 : 0) * (asc ? 1 : -1);
    });
    const head = h("tr", {}, cols.map((c) => h("th", { onclick: () => { asc = sortKey === c.k ? !asc : true; sortKey = c.k; draw(); } }, c.label)),
      actions ? h("th", {}, "") : null);
    const body = data.slice(0, 1500).map((r) => h("tr", {},
      cols.map((c) => h("td", { class: c.wrap ? "wrap" : "" }, c.fmt ? c.fmt(r[c.k], r) : r[c.k] ?? "")),
      actions ? h("td", {}, h("div", { class: "row", style: "margin:0;flex-wrap:nowrap" }, actions(r))) : null));
    box.replaceChildren(h("table", {}, h("thead", {}, head), h("tbody", {}, body)));
  }
  draw();
  if (input) wrap.append(h("div", { class: "row" }, input, h("span", { class: "muted" }, `${rows.length} items`)));
  wrap.append(box);
  return wrap;
}

async function watchJob(job, onDone) {
  toast(`${job.name}: started`);
  const poll = async () => {
    try {
      const j = await api(`/api/jobs/${job.id}`);
      if (j.status === "running") return setTimeout(poll, 3000);
      toast(`${j.name}: ${j.status}`, j.status === "failed");
      onDone && onDone(j);
    } catch (e) { setTimeout(poll, 5000); }
  };
  setTimeout(poll, 2000);
}

function every(ms, fn) { fn(); timers.push(setInterval(fn, ms)); }
function cleanup() {
  timers.forEach(clearInterval); timers = [];
  sockets.forEach((s) => { try { s.close(); } catch { } }); sockets = [];
  if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
}
function wsUrl(path) { return (location.protocol === "https:" ? "wss://" : "ws://") + location.host + path; }

// ------------------------------------------------------------------ lock screen

function showLock() { $("#lock").classList.remove("hidden"); $("#pin").focus(); }
async function checkLogin() {
  try {
    const r = await fetch("/api/whoami", { credentials: "same-origin" });
    if (!r.ok) { document.body.innerHTML = "<p style='padding:30px'>Not allowed from this account.</p>"; return false; }
    const me = await r.json();
    $("#lock-who").textContent = me.login === "local" ? "On this PC" : me.login;
    if (!me.unlocked) { showLock(); return false; }
    return true;
  } catch { return false; }
}
$("#unlock").onclick = async () => {
  $("#lock-msg").textContent = "";
  try {
    await api("/api/login", { method: "POST", body: { pin: $("#pin").value } });
    $("#pin").value = "";
    $("#lock").classList.add("hidden");
    show(current);
  } catch (e) { $("#lock-msg").textContent = e.message; }
};
$("#pin").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#unlock").click(); });
$("#logout").onclick = async () => { await post("/api/logout").catch(() => { }); cleanup(); showLock(); };

// ------------------------------------------------------------------ tabs

$("#tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-tab]");
  if (b) show(b.dataset.tab);
});

function show(tab) {
  cleanup();
  current = tab;
  location.hash = tab;
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  main.replaceChildren(loading());
  (VIEWS[tab] || VIEWS.home)().catch((e) => { if (e.message !== "locked") main.replaceChildren(h("p", { class: "err" }, e.message)); });
}

function subTabs(names, render) {
  const bar = h("div", { class: "sub" });
  const body = h("div");
  const go = (n) => {
    cleanup();
    bar.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.textContent === n));
    body.replaceChildren(loading());
    render(n, body).catch((e) => { if (e.message !== "locked") body.replaceChildren(h("p", { class: "err" }, e.message)); });
  };
  names.forEach((n) => bar.append(h("button", { onclick: () => go(n) }, n)));
  main.replaceChildren(bar, body);
  go(names[0]);
}

// ------------------------------------------------------------------ views

const VIEWS = {};

VIEWS.home = async () => {
  const grid = h("div", { class: "grid" });
  main.replaceChildren(grid);
  every(10000, async () => {
    let d;
    try { d = await api("/api/health"); } catch (e) { return; }
    const pill = $("#status-pill");
    const updates = d.core?.updates || {};
    const good = d.core && d.core.up;
    pill.className = "pill " + (good ? "ok" : "bad");
    pill.textContent = good ? "All good" : "Core down";
    const g = d.gpu || {};
    const ts = d.tailscale || {};
    const helper = d.helper;
    grid.replaceChildren(
      card("PC", h("div", { class: "big" }, d.hostname),
        kv([["Up for", fmtDur(d.uptime_s)], ["Signed in", (d.users || []).map((u) => u.name).join(", ") || "nobody"],
        ["Kid active", helper ? (helper.idle_s < 60 ? "yes (input in last minute)" : `idle ${fmtDur(helper.idle_s)}`) : "—"],
        ["Restart pending", d.pending_reboot ? "YES" : "no"], ["Processes", d.processes]])),
      card("CPU & memory", h("div", {}, `CPU ${d.cpu_pct}%` + (d.cpu_temp ? ` · ${d.cpu_temp} °C` : "")), bar(d.cpu_pct),
        h("div", {}, `RAM ${d.mem_pct}% of ${fmtBytes(d.mem_total)}`), bar(d.mem_pct)),
      card("Graphics", g.name ? [h("div", {}, `${g.name}`), h("div", {}, `Load ${g.util}% · ${g.temp} °C · ${g.power_w ?? "?"} W`), bar(g.util),
        h("div", {}, `VRAM ${Math.round(g.mem_used)} / ${Math.round(g.mem_total)} MiB`), bar(100 * g.mem_used / g.mem_total)] : h("p", { class: "muted" }, "No NVIDIA data")),
      card("Disks", (d.disks || []).map((x) => [h("div", {}, `${x.mount} ${fmtBytes(x.free)} free of ${fmtBytes(x.total)}`), bar(100 - x.pct_free, 90)])),
      card("Live updates", kv([
        ["Running UI", updates.runningUi || "—"], ["Pending", updates.pending || "—"],
        ["Core version", updates.coreVersion || "—"], ["Last switch", updates.lastSwitch || "—"],
        ["Result", updates.result || "—"], ["Mid-activity", updates.midActivity == null ? "—" : updates.midActivity ? "yes" : "no"]])),
      card("JaitraPlay", kv([["Core", h("span", {}, h("span", { class: "dot " + (good ? "ok" : "bad") }), good ? "running" : "DOWN")],
      ["Game window", d.game_running ? "open" : "closed"], ["Session limit", d.session_limit ? `${d.session_limit} min` : "none"]]),
        h("div", { class: "row" },
          h("button", { class: "small", onclick: () => act("Restart core", () => post("/api/jp", { action: "restart_core" }), "Restart JaitraPlay core?") }, "Restart core"),
          d.game_running ? h("button", { class: "small warn", onclick: () => act("Close game", () => post("/api/jp", { action: "close_game" }), "Close the JaitraPlay window now?") }, "Close game")
            : h("button", { class: "small primary", onclick: () => act("Start game", () => post("/api/jp", { action: "start_game" })) }, "Start game"))),
      card("Connection", kv([["Tailscale", ts.state || "?"], ["Name", ts.dns || ""], ["Peers", (ts.peers || []).map((p) => `${p.name}${p.online ? "" : " (off)"}`).join(", ")],
      ["Desktop helper", helper ? `running as ${helper.user}` : "not running"]])),
      card("Recent alerts", (d.alerts || []).length ? (d.alerts || []).map((a) => h("div", { class: "muted" }, `${new Date(a.t * 1000).toLocaleTimeString()} — ${a.subject}`)) : h("p", { class: "muted" }, "None")),
      card("Quick actions", h("div", { class: "row" },
        h("button", { class: "small", onclick: () => act("Lock", () => post("/api/desktop", { name: "lock" }), "Lock the PC screen?") }, "Lock screen"),
        h("button", { class: "small", onclick: () => act("Monitor", () => post("/api/desktop", { name: "monitor", on: false })) }, "Monitor off"),
        h("button", { class: "small", onclick: () => act("Monitor", () => post("/api/desktop", { name: "monitor", on: true })) }, "Monitor on"),
        h("button", { class: "small", onclick: () => { const t = prompt("Message to show on the PC screen:"); if (t) act("Message", () => post("/api/desktop", { name: "message", text: t })); } }, "Show message"),
        h("button", { class: "small danger", onclick: () => act("Restart", () => post("/api/power", { action: "restart", minutes: 0 }), "Restart the PC now?") }, "Restart PC"))),
    );
  });
};

// ------------------------------------------------------------------ screen

VIEWS.screen = async () => {
  const img = h("img", { alt: "" });
  const wrap = h("div", { class: "screen-wrap", tabindex: "0" }, img);
  const status = h("span", { class: "muted" }, "Connecting…");
  const ctl = h("input", { type: "checkbox" });
  const fps = h("select", {}, [2, 4, 6, 10, 15].map((v) => h("option", { value: v, selected: v === 6 }, `${v} fps`)));
  const q = h("select", {}, [[35, "Low"], [60, "Medium"], [80, "High"]].map(([v, l]) => h("option", { value: v, selected: v === 60 }, l)));
  const width = h("select", {}, [[960, "Small"], [1600, "Normal"], [2560, "Full"]].map(([v, l]) => h("option", { value: v, selected: v === 1600 }, l)));
  const text = h("input", { placeholder: "Type text to send…", style: "flex:1;min-width:140px" });
  const ws = new WebSocket(wsUrl("/api/screen"));
  ws.binaryType = "blob";
  sockets.push(ws);
  let frames = 0, last = performance.now(), url = null, control = false;
  const send = (o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
  const settings = () => send({ t: "settings", fps: +fps.value, q: +q.value, w: +width.value, control });
  ws.onopen = () => { status.textContent = "Live (view only)"; settings(); };
  ws.onclose = () => { status.textContent = "Disconnected"; };
  ws.onmessage = (ev) => {
    if (typeof ev.data === "string") { const m = JSON.parse(ev.data); if (m.t === "error") status.textContent = m.msg; return; }
    const u = URL.createObjectURL(ev.data);
    img.onload = () => { if (url) URL.revokeObjectURL(url); url = u; };
    img.src = u;
    frames++;
    const now = performance.now();
    if (now - last > 2000) { status.textContent = `${control ? "CONTROL" : "Live"} · ${(frames * 1000 / (now - last)).toFixed(1)} fps · ${fmtBytes(ev.data.size)}/frame`; frames = 0; last = now; }
  };
  [fps, q, width].forEach((s) => s.onchange = settings);
  ctl.onchange = () => {
    if (ctl.checked && !confirm("Control mode moves the real mouse/keyboard on the PC. Continue?")) { ctl.checked = false; return; }
    control = ctl.checked; wrap.classList.toggle("control", control); settings(); if (control) wrap.focus();
  };

  // ---- input
  const pos = (e) => { const r = img.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };
  let lastMove = 0;
  img.addEventListener("mousemove", (e) => { if (!control) return; const n = performance.now(); if (n - lastMove < 40) return; lastMove = n; send({ t: "move", ...pos(e) }); });
  img.addEventListener("mousedown", (e) => { if (!control) return; e.preventDefault(); wrap.focus(); send({ t: "down", b: e.button, ...pos(e) }); });
  img.addEventListener("mouseup", (e) => { if (!control) return; e.preventDefault(); send({ t: "up", b: e.button, ...pos(e) }); });
  img.addEventListener("contextmenu", (e) => { if (control) e.preventDefault(); });
  wrap.addEventListener("wheel", (e) => { if (!control) return; e.preventDefault(); send({ t: "wheel", dy: Math.round(e.deltaY), dx: Math.round(e.deltaX) }); }, { passive: false });
  wrap.addEventListener("keydown", (e) => { if (!control) return; e.preventDefault(); send({ t: "kd", code: e.code, key: e.key }); });
  wrap.addEventListener("keyup", (e) => { if (!control) return; e.preventDefault(); send({ t: "ku", code: e.code, key: e.key }); });
  // touch: tap = click, long press = right click
  let touchT = 0, touchP = null, longTimer = null;
  img.addEventListener("touchstart", (e) => {
    if (!control || e.touches.length !== 1) return; e.preventDefault();
    touchP = pos(e.touches[0]); touchT = Date.now();
    longTimer = setTimeout(() => { send({ t: "click", b: 2, ...touchP }); touchP = null; }, 650);
  }, { passive: false });
  img.addEventListener("touchmove", (e) => { if (!control || !touchP) return; e.preventDefault(); clearTimeout(longTimer); touchP = pos(e.touches[0]); send({ t: "move", ...touchP }); }, { passive: false });
  img.addEventListener("touchend", (e) => {
    if (!control) return; e.preventDefault(); clearTimeout(longTimer);
    if (touchP && Date.now() - touchT < 650) send({ t: "click", b: 0, ...touchP });
    touchP = null;
  }, { passive: false });

  const combo = (label, keys) => h("button", { class: "small", onclick: () => { if (!control) return toast("Turn on control first", true); send({ t: "combo", keys }); } }, label);
  main.replaceChildren(
    h("div", { class: "toolbar" },
      h("label", { class: "row", style: "margin:0" }, ctl, " Control"),
      fps, q, width,
      h("button", { class: "small", onclick: () => (wrap.requestFullscreen ? wrap.requestFullscreen() : null) }, "Full screen"),
      status),
    wrap,
    h("div", { class: "toolbar" },
      combo("Esc", ["Esc"]), combo("Win", ["Win"]), combo("Alt+Tab", ["Alt", "Tab"]), combo("Alt+F4", ["Alt", "F4"]),
      combo("Ctrl+Shift+Esc", ["Ctrl", "Shift", "Esc"]), combo("Win+D", ["Win", "KeyD"]), combo("Win+R", ["Win", "KeyR"]),
      h("button", { class: "small", onclick: () => act("Lock", () => post("/api/desktop", { name: "lock" })) }, "Lock (Win+L)")),
    h("div", { class: "toolbar" }, text,
      h("button", { class: "small primary", onclick: () => { if (!control) return toast("Turn on control first", true); send({ t: "text", text: text.value }); text.value = ""; } }, "Send text")),
    h("p", { class: "muted" }, "View is silent. Control moves the real pointer, so use it when nobody is playing. Admin (UAC) prompts and the Windows sign-in screen can't be seen or clicked — use Terminal instead."),
  );
};

// ------------------------------------------------------------------ JaitraPlay

VIEWS.play = async () => {
  subTabs(["Overview", "AI models", "Logs"], async (n, body) => {
    if (n === "Overview") {
      const d = await api("/api/jp");
      const models = (d.ai_model && (d.ai_model.models || d.ai_model.available)) || [];
      const limit = h("input", { type: "number", min: 0, max: 240, value: d.session_limit || "", placeholder: "minutes (blank = none)", style: "width:170px" });
      body.replaceChildren(h("div", { class: "grid" },
        card("Status", kv([["Core", d.core.up ? "running" : `DOWN ${d.core.error || ""}`], ["Game window", d.game_running ? "open" : "closed"],
        ["AI model", JSON.stringify(d.ai_model && (d.ai_model.active || d.ai_model.selected || d.ai_model.model) || "")]]),
          h("div", { class: "row" },
            h("button", { class: "small primary", onclick: () => act("Start", () => post("/api/jp", { action: "start_game" })) }, "Start game"),
            h("button", { class: "small", onclick: () => act("Restart game", () => post("/api/jp", { action: "restart_game" }), "Close and reopen the game window?") }, "Restart game"),
            h("button", { class: "small warn", onclick: () => act("Close", () => post("/api/jp", { action: "close_game" }), "Close the game window now?") }, "Close game"),
            h("button", { class: "small", onclick: () => act("Restart core", () => post("/api/jp", { action: "restart_core" }), "Restart core?") }, "Restart core"),
            h("button", { class: "small", onclick: () => act("Restart Ollama", () => post("/api/jp", { action: "restart_ollama" })) }, "Restart Ollama"),
            h("button", { class: "small", onclick: () => act("Backup", () => post("/api/jp", { action: "backup" })) }, "Backup faces & progress"))),
        card("Session limit", h("p", { class: "muted" }, "App setting limits.session_minutes; applies after core restart."),
          h("div", { class: "row" }, limit, h("button", { class: "small primary", onclick: () => act("Limit", () => post("/api/jp", { action: "set_limit", minutes: limit.value ? +limit.value : null })) }, "Save"))),
        card("Volume", volumeBox()),
        card("Learning", h("pre", { class: "out" }, JSON.stringify(d.learning, null, 2).slice(0, 6000))),
        card("Live snapshot", h("pre", { class: "out" }, JSON.stringify(d.snapshot, null, 2).slice(0, 6000))),
      ));
      void models;
    } else if (n === "AI models") {
      const [d, jp] = await Promise.all([api("/api/ollama"), api("/api/jp")]);
      const name = h("input", { placeholder: "model name, e.g. qwen3:4b" });
      body.replaceChildren(
        card("Used by JaitraPlay", h("pre", { class: "out" }, JSON.stringify(jp.ai_model, null, 2))),
        h("div", { class: "row" }, name,
          h("button", { class: "small primary", onclick: () => act("Use", () => post("/api/jp", { action: "set_model", model: name.value })) }, "Use in JaitraPlay"),
          h("button", { class: "small", onclick: async () => { const j = await post("/api/ollama", { action: "pull", model: name.value }); watchJob(j); } }, "Download (pull)"),
          h("button", { class: "small", onclick: () => act("Unload", () => post("/api/ollama", { action: "unload" })) }, "Unload from GPU")),
        h("h3", {}, "Loaded now"),
        table(d.loaded, [{ k: "name", label: "Model" }, { k: "size_vram", label: "VRAM", fmt: fmtBytes }], null, { filter: false }),
        h("h3", {}, "Installed"),
        table(d.models, [{ k: "name", label: "Model" }, { k: "size", label: "Size", fmt: fmtBytes }, { k: "modified_at", label: "Modified" }],
          (r) => [h("button", { class: "small", onclick: () => { name.value = r.name; } }, "Select"),
          h("button", { class: "small danger", onclick: () => act("Delete", () => post("/api/ollama", { action: "delete", model: r.name }), `Delete ${r.name}?`) }, "Delete")]));
    } else {
      const logs = await api("/api/jp/logs");
      const out = h("pre", { class: "out" }, "Pick a log");
      body.replaceChildren(table(logs, [{ k: "name", label: "File" }, { k: "size", label: "Size", fmt: fmtBytes }, { k: "mtime", label: "Changed", fmt: fmtTime }],
        (r) => [h("button", { class: "small", onclick: async () => { out.textContent = (await api(`/api/jp/log?file=${encodeURIComponent(r.name)}`)).text; out.scrollTop = 1e9; } }, "View")]), out);
    }
  });
};

function volumeBox() {
  const range = h("input", { type: "range", min: 0, max: 100, style: "width:100%" });
  const label = h("span", { class: "muted" }, "");
  post("/api/desktop", { name: "volume" }).then((r) => { const v = r.result || {}; range.value = Math.round((v.level || 0) * 100); label.textContent = v.error || `${range.value}%${v.muted ? " (muted)" : ""}`; }).catch(() => { });
  range.onchange = () => act("Volume", async () => { const r = await post("/api/desktop", { name: "volume", level: range.value / 100 }); label.textContent = `${range.value}%`; return { result: `Volume ${range.value}%` }; });
  return h("div", {}, range, h("div", { class: "row" }, label,
    h("button", { class: "small", onclick: () => act("Mute", () => post("/api/desktop", { name: "volume", mute: true })) }, "Mute"),
    h("button", { class: "small", onclick: () => act("Unmute", () => post("/api/desktop", { name: "volume", mute: false })) }, "Unmute")));
}

// ------------------------------------------------------------------ system

VIEWS.system = async () => {
  subTabs(["Processes", "Services", "Scheduled tasks", "Event log", "Installed apps"], async (n, body) => {
    if (n === "Processes") {
      const rows = await api("/api/processes");
      body.replaceChildren(table(rows, [{ k: "pid", label: "PID" }, { k: "name", label: "Name" }, { k: "mem", label: "Memory", fmt: fmtBytes }, { k: "user", label: "User" }, { k: "exe", label: "Path", wrap: true }],
        (r) => [h("button", { class: "small danger", onclick: () => act("End", () => post(`/api/processes/${r.pid}`, { action: "kill" }), `End ${r.name} (${r.pid})?`) }, "End"),
        h("select", { class: "small", onchange: (e) => e.target.value && act("Priority", () => post(`/api/processes/${r.pid}`, { action: "priority", level: e.target.value })) },
          h("option", { value: "" }, "Priority…"), ["idle", "below", "normal", "above", "high"].map((p) => h("option", { value: p }, p)))]));
    } else if (n === "Services") {
      const rows = await api("/api/services");
      body.replaceChildren(table(rows, [{ k: "DisplayName", label: "Service" }, { k: "Name", label: "Name" }, { k: "State", label: "State" }, { k: "StartMode", label: "Start" }],
        (r) => ["start", "stop", "restart"].map((a) => h("button", { class: "small", onclick: () => act(a, () => post("/api/services", { name: r.Name, action: a }), `${a} ${r.DisplayName}?`) }, a))
          .concat(h("select", { class: "small", onchange: (e) => e.target.value && act("Startup", () => post("/api/services", { name: r.Name, action: e.target.value })) },
            h("option", { value: "" }, "Startup…"), ["automatic", "manual", "disabled"].map((p) => h("option", { value: p }, p))))));
    } else if (n === "Scheduled tasks") {
      const rows = await api("/api/tasks");
      body.replaceChildren(table(rows, [{ k: "Name", label: "Task" }, { k: "Path", label: "Folder" }, { k: "State", label: "State" }, { k: "LastRun", label: "Last run" }, { k: "LastResult", label: "Result" }, { k: "NextRun", label: "Next" }],
        (r) => ["run", "end", "enable", "disable"].map((a) => h("button", { class: "small", onclick: () => act(a, () => post("/api/tasks", { path: r.Path, name: r.Name, action: a })) }, a))));
    } else if (n === "Event log") {
      const hours = h("select", {}, [6, 24, 72, 168].map((v) => h("option", { value: v, selected: v === 24 }, `last ${v} h`)));
      const lvl = h("select", {}, [[2, "Errors"], [3, "Errors + warnings"]].map(([v, l]) => h("option", { value: v, selected: v === 3 }, l)));
      const out = h("div", {}, loading());
      const load = async () => { out.replaceChildren(loading()); const rows = await api(`/api/events?hours=${hours.value}&level=${lvl.value}`); out.replaceChildren(table(rows, [{ k: "Time", label: "Time" }, { k: "Level", label: "Level" }, { k: "Source", label: "Source" }, { k: "Id", label: "ID" }, { k: "Message", label: "Message", wrap: true }])); };
      hours.onchange = lvl.onchange = load;
      body.replaceChildren(h("div", { class: "row" }, hours, lvl), out);
      await load();
    } else {
      const rows = await api("/api/apps");
      const pkg = h("input", { placeholder: "winget id, e.g. Mozilla.Firefox" });
      const out = h("pre", { class: "out hidden" });
      const run = async (action) => { const j = await post("/api/winget", { action, package: pkg.value }); watchJob(j, (r) => { out.classList.remove("hidden"); out.textContent = r.result; }); };
      body.replaceChildren(
        h("div", { class: "row" }, pkg, ...["search", "install", "upgrade", "uninstall"].map((a) => h("button", { class: "small", onclick: () => run(a) }, a)),
          h("button", { class: "small", onclick: () => run("upgrades") }, "List upgrades"),
          h("button", { class: "small warn", onclick: () => confirm("Upgrade all apps silently?") && run("upgrade-all") }, "Upgrade all")),
        out,
        table(rows, [{ k: "DisplayName", label: "App" }, { k: "DisplayVersion", label: "Version" }, { k: "Publisher", label: "Publisher" }, { k: "InstallDate", label: "Installed" }]));
    }
  });
};

// ------------------------------------------------------------------ updates + power

VIEWS.updates = async () => {
  subTabs(["Windows Update", "Power"], async (n, body) => {
    if (n === "Windows Update") {
      const list = h("div", {}, h("p", { class: "muted" }, "Search runs on the PC and can take a few minutes."));
      const hist = await api("/api/updates/history").catch(() => []);
      body.replaceChildren(
        h("div", { class: "row" },
          h("button", { class: "primary", onclick: async () => { list.replaceChildren(loading("Searching…")); watchJob(await post("/api/updates/search"), (j) => list.replaceChildren(Array.isArray(j.result) ? table(j.result, [{ k: "Title", label: "Update", wrap: true }, { k: "SizeMB", label: "MB" }, { k: "Reboot", label: "Restart?" }]) : h("pre", { class: "out" }, String(j.result)))); } }, "Check for updates"),
          h("button", { class: "warn", onclick: async () => { if (!confirm("Download and install all updates now (no restart)?")) return; watchJob(await post("/api/updates/install"), (j) => list.replaceChildren(h("pre", { class: "out" }, JSON.stringify(j.result, null, 2)))); } }, "Install all (no restart)"),
          h("button", { onclick: () => { const d = prompt("Pause updates for how many days? (0 = resume, max 35)", "7"); if (d !== null) act("Pause", () => post("/api/updates/pause", { days: +d })); } }, "Pause / resume")),
        list, h("h3", {}, "History"), table(hist, [{ k: "Date", label: "Date" }, { k: "Title", label: "Update", wrap: true }, { k: "Result", label: "Result", fmt: (v) => ({ 2: "OK", 3: "OK (partial)", 4: "FAILED", 5: "Aborted" })[v] || v }]));
    } else {
      const mins = h("input", { type: "number", min: 0, value: 0, style: "width:90px" });
      const plan = await post("/api/power", { action: "plan" }).catch(() => ({ text: "" }));
      body.replaceChildren(
        card("Restart / shut down", h("div", { class: "row" }, "In", mins, "minutes"),
          h("div", { class: "row" },
            h("button", { class: "danger", onclick: () => act("Restart", () => post("/api/power", { action: "restart", minutes: +mins.value }), `Restart the PC in ${mins.value} min?`) }, "Restart"),
            h("button", { class: "danger", onclick: () => act("Shut down", () => post("/api/power", { action: "shutdown", minutes: +mins.value }), `Shut down? Nobody can turn it back on remotely!`) }, "Shut down"),
            h("button", { onclick: () => act("Cancel", () => post("/api/power", { action: "cancel" })) }, "Cancel pending"))),
        card("Sleep", h("button", { onclick: () => act("No sleep", () => post("/api/power", { action: "nosleep" })) }, "Make sure PC never sleeps")),
        card("Power plan", h("pre", { class: "out" }, plan.text)));
    }
  });
};

// ------------------------------------------------------------------ files

VIEWS.files = async () => {
  let path = localStorage.getItem("jr_path") ?? "C:\\Guru\\Learning";
  const crumbs = h("div", { class: "row" });
  const list = h("div");
  const editor = h("div");
  const upload = h("input", { type: "file", multiple: true, class: "hidden" });
  async function open(p) {
    try {
      const d = await api(`/api/files?path=${encodeURIComponent(p)}`);
      path = d.path; localStorage.setItem("jr_path", path);
      editor.replaceChildren();
      crumbs.replaceChildren(
        h("button", { class: "small", onclick: () => open(d.parent ?? "") }, "⬆ Up"),
        h("input", { value: path, style: "flex:1;min-width:200px", onkeydown: (e) => e.key === "Enter" && open(e.target.value) }),
        h("button", { class: "small", onclick: () => upload.click() }, "Upload"),
        h("button", { class: "small", onclick: () => { const n = prompt("New folder name"); if (n) act("Folder", () => post("/api/files/op", { op: "mkdir", path: join(path, n) })).then(() => open(path)); } }, "New folder"),
        h("a", { href: `/api/files/download?path=${encodeURIComponent(path)}` }, h("button", { class: "small" }, "Download folder (zip)")));
      list.replaceChildren(table(d.entries, [{ k: "name", label: "Name", fmt: (v, r) => (r.dir ? "📁 " : "📄 ") + v }, { k: "size", label: "Size", fmt: (v, r) => r.dir ? "" : fmtBytes(v) }, { k: "mtime", label: "Changed", fmt: fmtTime }],
        (r) => r.dir ? [h("button", { class: "small primary", onclick: () => open(join(path, r.name)) }, "Open")] : [
          h("a", { href: `/api/files/download?path=${encodeURIComponent(join(path, r.name))}` }, h("button", { class: "small" }, "Download")),
          h("button", { class: "small", onclick: () => edit(join(path, r.name)) }, "Edit"),
          h("button", { class: "small", onclick: () => { const n = prompt("Rename to", r.name); if (n) act("Rename", () => post("/api/files/op", { op: "rename", path: join(path, r.name), name: n })).then(() => open(path)); } }, "Rename"),
          h("button", { class: "small danger", onclick: () => act("Delete", () => post("/api/files/op", { op: "delete", path: join(path, r.name) }), `Delete ${r.name}?`).then(() => open(path)) }, "Delete")]));
    } catch (e) { toast(e.message, true); }
  }
  async function edit(p) {
    const d = await api(`/api/files/text?path=${encodeURIComponent(p)}`).catch((e) => toast(e.message, true));
    if (!d) return;
    const ta = h("textarea", {}, d.text);
    editor.replaceChildren(card(`Editing ${p}`, ta, h("div", { class: "row" },
      h("button", { class: "primary", onclick: () => act("Save", () => post("/api/files/op", { op: "save", path: p, text: ta.value })) }, "Save (keeps .bak copy)"),
      h("button", { onclick: () => editor.replaceChildren() }, "Close"))));
    editor.scrollIntoView();
  }
  upload.onchange = async () => {
    const fd = new FormData();
    [...upload.files].forEach((f) => fd.append("file", f, f.name));
    await act("Upload", () => api(`/api/files/upload?dir=${encodeURIComponent(path)}`, { method: "POST", body: fd }));
    upload.value = ""; open(path);
  };
  main.replaceChildren(crumbs, upload, editor, list);
  open(path);
};
function join(a, b) { return a ? (a.endsWith("\\") || a.endsWith("/") ? a + b : a + "\\" + b) : b; }

// ------------------------------------------------------------------ terminal

VIEWS.terminal = async () => {
  const out = h("pre", { class: "out", style: "min-height:50vh" });
  const cwd = h("span", { class: "muted" }, "");
  const input = h("input", { placeholder: "PowerShell command (Enter to run)", autocomplete: "off", autocapitalize: "off", spellcheck: "false" });
  const who = h("select", {}, h("option", { value: "system" }, "as SYSTEM (admin)"), h("option", { value: "user" }, "as signed-in user"));
  const hist = JSON.parse(localStorage.getItem("jr_hist") || "[]"); let hi = hist.length;
  const ws = new WebSocket(wsUrl("/api/terminal"));
  sockets.push(ws);
  ws.onopen = () => { out.textContent = "Connected. Each command runs in a fresh PowerShell; the folder is remembered.\n"; };
  ws.onclose = () => { out.textContent += "\n[disconnected]"; };
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); out.textContent += m.out + "\n"; cwd.textContent = m.cwd; out.scrollTop = 1e9; input.disabled = false; input.focus(); };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && input.value.trim()) {
      out.textContent += `\nPS ${cwd.textContent}> ${input.value}\n`;
      hist.push(input.value); localStorage.setItem("jr_hist", JSON.stringify(hist.slice(-100))); hi = hist.length;
      ws.send(JSON.stringify({ cmd: input.value, as: who.value })); input.value = ""; input.disabled = true;
    } else if (e.key === "ArrowUp") { hi = Math.max(0, hi - 1); input.value = hist[hi] || ""; e.preventDefault(); }
    else if (e.key === "ArrowDown") { hi = Math.min(hist.length, hi + 1); input.value = hist[hi] || ""; e.preventDefault(); }
  });
  main.replaceChildren(h("div", { class: "term" }, out, h("div", { class: "row" }, who, cwd), h("div", { class: "row" }, input,
    h("button", { class: "small", onclick: () => { out.textContent = ""; } }, "Clear"))),
    h("p", { class: "muted" }, "Tip: long commands (installers) can take minutes. For a full interactive shell use OpenSSH from your laptop: ssh <user>@<pc-name>."));
  input.focus();
};

// ------------------------------------------------------------------ more

VIEWS.more = async () => {
  subTabs(["Network", "Security", "Storage", "Alerts", "SSH keys", "Sessions", "Jobs", "Settings"], async (n, body) => {
    if (n === "Network") {
      const d = await api("/api/network");
      const host = h("input", { value: "8.8.8.8" }); const out = h("pre", { class: "out" }, "");
      body.replaceChildren(table(d.adapters || [], [{ k: "Name", label: "Adapter" }, { k: "Status", label: "Status" }, { k: "Speed", label: "Speed" }, { k: "IP", label: "IP" }, { k: "Desc", label: "Device" }], null, { filter: false }),
        card("Tailscale", h("pre", { class: "out" }, JSON.stringify(d.tailscale, null, 2))),
        card("Wi-Fi", h("pre", { class: "out" }, d.wifi || "No Wi-Fi")),
        card("Ping", h("div", { class: "row" }, host, h("button", { class: "small", onclick: async () => { out.textContent = "…"; out.textContent = (await post("/api/ping", { host: host.value }).catch((e) => ({ result: e.message }))).result; } }, "Ping")), out));
    } else if (n === "Security") {
      const d = await api("/api/defender");
      body.replaceChildren(card("Microsoft Defender", h("pre", { class: "out" }, JSON.stringify(d.status, null, 2)),
        h("div", { class: "row" }, ["update", "quick", "full"].map((a) => h("button", { class: "small", onclick: () => act(a, () => post("/api/defender", { action: a })) }, { update: "Update signatures", quick: "Quick scan", full: "Full scan" }[a])))),
        h("h3", {}, "Recent threats"), table(Array.isArray(d.threats) ? d.threats : [], [{ k: "Time", label: "Time" }, { k: "Resources", label: "File", wrap: true }, { k: "ActionSuccess", label: "Handled" }], null, { filter: false }));
    } else if (n === "Storage") {
      let p = "C:\\";
      const go = async (path) => {
        p = path; body.replaceChildren(loading("Measuring folders (up to 20 s)…"));
        const d = await api(`/api/storage?path=${encodeURIComponent(path)}`);
        body.replaceChildren(h("div", { class: "row" }, h("b", {}, d.path),
          h("button", { class: "small warn", onclick: async () => watchJob(await post("/api/storage/clean")) }, "Clean temp files")),
          table(d.rows, [{ k: "name", label: "Folder/file" }, { k: "size", label: "Size", fmt: (v, r) => fmtBytes(v) + (r.partial ? "+" : "") }],
            (r) => r.dir ? [h("button", { class: "small", onclick: () => go(join(p, r.name)) }, "Open")] : []));
      };
      await go(p);
    } else if (n === "Alerts") {
      const d = await api("/api/alerts");
      const f = (k, v, t = "text") => h("input", { type: t, value: v ?? "", "data-k": k });
      const host = f("host", d.smtp.host), port = f("port", d.smtp.port, "number"), user = f("user", d.smtp.user), pass = f("password", "", "password"), to = f("to", d.smtp.to);
      const en = h("input", { type: "checkbox", checked: d.smtp.enabled });
      pass.placeholder = d.smtp.password_set ? "(saved — leave blank to keep)" : "Gmail app password";
      body.replaceChildren(card("Email alerts (Gmail: use an App Password)",
        kv([["SMTP host", host], ["Port", port], ["From (Gmail)", user], ["App password", pass], ["Send to", to], ["Enabled", en]]),
        h("div", { class: "row" },
          h("button", { class: "primary", onclick: () => act("Save", () => post("/api/alerts", { smtp: { host: host.value, port: +port.value, user: user.value, password: pass.value, to: to.value, enabled: en.checked } })) }, "Save"),
          h("button", { onclick: () => act("Test", () => post("/api/alerts/test")) }, "Send test email"))),
        h("h3", {}, "Recent alerts"), table(d.recent, [{ k: "t", label: "Time", fmt: fmtTime }, { k: "subject", label: "Alert", wrap: true }]));
    } else if (n === "SSH keys") {
      const keys = await api("/api/ssh");
      const ta = h("textarea", { style: "min-height:90px", placeholder: "Paste your laptop's public key (ssh-ed25519 AAAA… you@laptop)" });
      body.replaceChildren(card("Add key", h("p", { class: "muted" }, "On your laptop: ssh-keygen -t ed25519, then paste the contents of .ssh\\id_ed25519.pub here."), ta,
        h("button", { class: "primary", onclick: () => act("Add key", () => post("/api/ssh", { key: ta.value })).then(() => show("more")) }, "Add key")),
        table(keys, [{ k: "type", label: "Type" }, { k: "comment", label: "Comment" }, { k: "fingerprint", label: "Key end" }],
          (r) => [h("button", { class: "small danger", onclick: () => act("Remove", () => post("/api/ssh", { remove: +r.index }), "Remove this key?") }, "Remove")], { filter: false }));
    } else if (n === "Sessions") {
      body.replaceChildren(table(await api("/api/sessions"), [{ k: "t", label: "Time" }, { k: "who", label: "Who" }, { k: "action", label: "Action" }, { k: "detail", label: "Detail", wrap: true }]));
    } else if (n === "Jobs") {
      const draw = async () => body.replaceChildren(table(await api("/api/jobs"), [{ k: "name", label: "Job" }, { k: "status", label: "Status" }, { k: "started", label: "Started", fmt: fmtTime },
      { k: "result", label: "Result", wrap: true, fmt: (v) => (typeof v === "string" ? v : JSON.stringify(v) || "").slice(0, 3000) }], null, { filter: false }));
      every(5000, draw);
    } else {
      const s = await api("/api/settings");
      const logins = h("input", { value: s.allowed_logins.join(", "), style: "width:100%" });
      const oldp = h("input", { type: "password", inputmode: "numeric", placeholder: "current PIN" });
      const newp = h("input", { type: "password", inputmode: "numeric", placeholder: "new PIN (6-12 digits)" });
      body.replaceChildren(
        card("Allowed Tailscale logins", logins, h("button", { class: "small primary", onclick: () => act("Save", () => post("/api/settings", { allowed_logins: logins.value.split(",") })) }, "Save")),
        card("Change PIN", h("div", { class: "row" }, oldp, newp, h("button", { class: "small primary", onclick: () => act("PIN", () => post("/api/settings", { old_pin: oldp.value, new_pin: newp.value })) }, "Change"))),
        card("Update", h("p", { class: "muted" }, `Remote v${s.version}. Pulls the latest JaitraPlay from GitHub and updates this remote tool.`),
          h("div", { class: "row" },
            h("button", { class: "warn", onclick: async () => confirm("git pull and update now?") && watchJob(await post("/api/selfupdate")) }, "Update from GitHub"),
            h("button", { onclick: () => act("Restart agent", () => post("/api/agent/restart"), "Restart the remote agent? (back in ~1 min)") }, "Restart remote agent"))),
        card("Windows app", h("p", {}, "Download the Windows client for your laptop (unzip, run JaitraPlay Remote.exe):"),
          h("a", { href: "/download/client" }, "JaitraPlay-Remote-win64.zip")));
    }
  });
};

// ------------------------------------------------------------------ start

(async () => {
  const tab = (location.hash || "#home").slice(1);
  current = VIEWS[tab] ? tab : "home";
  if (await checkLogin()) show(current);
})();
