// Run with node apps/ui/layout.mjs <path to Chrome headless shell>
import { execFileSync } from "node:child_process";
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const dir = mkdtempSync(join(tmpdir(), "jaitra-layout-"));
try {
  const page = join(dir, "layout.html");
  const css = readFileSync(new URL("./src/theme/global.css", import.meta.url), "utf8");
  writeFileSync(page, `<!doctype html><html data-mode="desk"><style>${css}</style>
    <nav class="app-controls"><button>Setup</button></nav>
    <main class="stage stage-hub"><div></div><section class="panel game-panel">
      <div class="game-toolbar"><button class="back-button game-back">Back</button></div>
      <h2 class="game-question">Find every matching pair</h2>
      <div class="memory-size-picker"><button>8 x 8</button></div>
      <div class="memory-grid memory-size-8">${'<button class="memory-card">?</button>'.repeat(64)}</div>
    </section></main>
    <div class="storybook-book-shell"><div class="storybook-book"><div></div><div></div></div></div>
    <div class="hub"><div class="shelf-section"></div><div class="shelf-section"></div></div>
    <script>
      const el = selector => document.querySelector(selector);
      const columns = selector => getComputedStyle(el(selector)).gridTemplateColumns.split(" ").length;
      const panel = el(".game-panel");
      document.body.textContent = JSON.stringify([innerWidth, innerHeight, el("button").offsetHeight,
        el(".memory-card").offsetWidth, el(".memory-card").offsetHeight, panel.scrollHeight <= panel.clientHeight,
        columns(".storybook-book"), columns(".hub")]);
    </script>`);
  for (const snapshot of [[2560, 1440, 56, 100, 100, true, 2, 2], [1920, 1080, 48, 81, 81, true, 2, 2]]) {
    const [width, height] = snapshot;
    const output = execFileSync(process.argv[2], ["--headless", "--single-process", "--in-process-gpu", "--disable-gpu", "--dump-dom",
      "--user-data-dir=" + dir, "--window-size=" + width + "," + height, pathToFileURL(page).href],
      { encoding: "utf8", windowsHide: true });
    const actual = JSON.parse(output.match(/<body>(\[.*?\])/)[1]);
    console.log(actual);
    assert.deepEqual(actual, snapshot);
  }
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
