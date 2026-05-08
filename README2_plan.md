# ScreenSense — Engineering Implementation Plan

**Solo Developer • 10–14 Day Build Plan • MVP-First**

> Electron + Node.js • Windows • Local-first

---

## Phase Overview

| Phase | Focus | Days | Outcome |
|---|---|---|---|
| Phase 1 | Project scaffold + Windows API proof | 1–2 | Can read active window |
| Phase 2 | Tracker + Storage | 3–5 | Data flows to disk |
| Phase 3 | Widget UI | 6–8 | Floating widget live |
| Phase 4 | Polish + Packaging | 9–10 | Installable `.exe` |
| Phase 5 | Buffer + stabilisation | 11–14 | Ship-ready |

---

## How to Use This Document

This is an **execution plan, not a spec**. Each section maps directly to something you open in your editor. Read it once top-to-bottom before writing any code — the order of modules matters.

| Symbol | Meaning |
|---|---|
| ✅ | Do this — it is required for v1 |
| ⚠️ | Simplification decision — deliberate shortcut for v1 |
| → | Dependency: this module needs that module to exist first |
| `[SKIP v1]` | Explicitly deferred — do not build in v1 |

> ⚠️ **This plan is optimised for one person building in 1–2 weeks. Resist the urge to add abstractions. Write the simplest code that is correct.**

---

## Table of Contents

1. [Folder Structure](#1-folder-structure)
2. [Module Build Order](#2-module-build-order)
3. [Module Responsibilities](#3-module-responsibilities)
4. [Module Dependency Map](#4-module-dependency-map)
5. [V1 Simplifications — Deliberate Trade-offs](#5-v1-simplifications--deliberate-trade-offs)
6. [Phase-by-Phase Milestones](#6-phase-by-phase-milestones)
7. [default_categories.json — Starter Ruleset](#7-default_categoriesjson--starter-ruleset)
8. [Pre-Ship Checklist](#8-pre-ship-checklist)
9. [Quick Reference — Commands](#9-quick-reference--commands)

---

## 1. Folder Structure

Create this on Day 1 and never restructure it. Every file you write will live here.

```
screensense/
├── main.js                     ← Electron entry point
├── package.json
├── electron-builder.yml        ← Packaging config
│
├── src/
│   ├── tracker/
│   │   ├── poller.js           ← Worker thread: Windows API polling loop
│   │   ├── parser.js           ← Window title → domain/app name
│   │   └── idle.js             ← Idle + lock screen detection
│   │
│   ├── storage/
│   │   ├── writer.js           ← Atomic JSON file writes
│   │   ├── reader.js           ← Read today's sessions for aggregation
│   │   └── rollover.js         ← Midnight day-change logic
│   │
│   ├── categorisation/
│   │   └── engine.js           ← Rule resolution: override → default → neutral
│   │
│   ├── aggregator.js           ← In-memory accumulator + 5s stats snapshot
│   ├── ipc.js                  ← All ipcMain channel registrations
│   └── tray.js                 ← System tray icon + menu
│
├── widget/
│   ├── index.html              ← Widget shell
│   ├── widget.js               ← Renderer logic (vanilla JS)
│   └── widget.css              ← Widget styles
│
├── resources/
│   ├── default_categories.json ← Built-in categorisation rules
│   ├── icon.ico                ← App icon
│   └── tray-icon.ico           ← Tray icon (16×16)
│
└── scripts/
    └── rebuild.sh              ← Runs electron-rebuild after npm install
```

> ✅ Keep `widget/` flat — `index.html`, `widget.js`, `widget.css` in one folder. No bundler, no React. Load them directly via Electron. This eliminates an entire class of build complexity.

### What lives in `%APPDATA%\ScreenSense\` (runtime, not source)

```
data/YYYY-MM-DD.json   — daily session logs
settings.json          — user preferences
user_categories.json   — category overrides
error.log              — crash/error traces
```

> ⚠️ Never hard-code `%APPDATA%`. Use `app.getPath('userData')` in Electron — it resolves to the correct path on every machine.

---

## 2. Module Build Order

Build in this exact order. Each row depends on everything above it being stable before you start.

| Order | Module / File | Why This Order |
|---|---|---|
| 1 | `package.json` + `main.js` scaffold | Electron must boot before anything else can be tested |
| 2 | `src/tracker/poller.js` | Core data source — everything downstream needs real window data |
| 3 | `src/tracker/idle.js` | Without idle detection, poller data is wrong from the start |
| 4 | `src/tracker/parser.js` | Depends on raw poller output; feeds into categorisation |
| 5 | `resources/default_categories.json` | Data file, no code — define it early so `engine.js` can load it |
| 6 | `src/categorisation/engine.js` | Needs parser output + categories file |
| 7 | `src/storage/writer.js` | Needs categorised sessions to store |
| 8 | `src/storage/rollover.js` | Thin logic on top of `writer.js` |
| 9 | `src/aggregator.js` | Needs writer + categorisation to compute live stats |
| 10 | `src/ipc.js` | Glue layer — needs aggregator to have data to push |
| 11 | `widget/` (HTML + CSS + JS) | Needs IPC to be wired; can use mock data to develop in parallel |
| 12 | `src/tray.js` | Needs main process stable; low risk, build last of core |
| 13 | `src/storage/reader.js` | Only needed if you add a history view — skip in v1 widget |
| 14 | `electron-builder.yml` + packaging | Build this last — packaging breaks are easier to fix at the end |

> ⚠️ `reader.js` is listed at 13 because the v1 widget reads from the **in-memory aggregator**, NOT from disk. `reader.js` is only needed for a history view (future scope). Include the file stub, but do not implement it in v1.

---

## 3. Module Responsibilities

### `src/tracker/poller.js`

Runs as a Node.js Worker thread. This is the heartbeat of the entire app.

| Attribute | Value |
|---|---|
| Runs in | Worker thread (`new Worker('./src/tracker/poller.js')`) |
| Polling interval | 1000 ms (configurable via `workerData`) |
| Windows API call | `GetForegroundWindow` → `GetWindowTextW` via native addon or PowerShell fallback |
| Output (per tick) | `{ processName, windowTitle, timestamp }` posted to main thread via `parentPort.postMessage()` |
| Does NOT do | Categorisation, parsing, storage — only raw capture |

#### V1 Simplification: PowerShell Fallback

> ⚠️ `node-ffi-napi` requires compiling a native addon — this can eat a full day on Windows. For v1, use a PowerShell one-liner as a subprocess to get the foreground window. It adds ~50ms latency per poll, which is fine at a 1-second interval. Switch to native addon in v2 if CPU becomes an issue.

```javascript
// v1 fallback — no native addon required
const { execSync } = require('child_process');

function getForegroundWindow() {
  const out = execSync(
    'powershell -Command "Get-Process | Where-Object {$_.MainWindowHandle -ne 0}'
    + ' | Sort CPU -Desc | Select -First 1 | Select ProcessName,MainWindowTitle | ConvertTo-Json"',
    { encoding: 'utf8', timeout: 800 }
  );
  return JSON.parse(out);
}
```

---

### `src/tracker/idle.js`

Determines whether user input has occurred recently. Exports a single function.

| Export | Signature | Notes |
|---|---|---|
| `isIdle(thresholdMs)` | `boolean` | Uses `GetLastInputInfo` via PowerShell or native. Returns `true` if no input in `thresholdMs`. |
| `isLocked()` | `boolean` | Checks if workstation is locked. V1: spawn `query session` CLI and check State column. |

> ⚠️ V1 simplification: poll `isIdle()` inside `poller.js` on every tick. If idle, emit a `{ type: 'idle' }` message instead of a window event. Main process stops accumulating time. This avoids the complexity of `WM_WTSSESSION_CHANGE` event subscription.

---

### `src/tracker/parser.js`

Pure function module. Zero side effects. Takes raw `{ processName, windowTitle }` and returns enriched data.

| Export | Input | Output |
|---|---|---|
| `parse(raw)` | `{ processName, windowTitle }` | `{ appName, domain \| null, displayTitle, isIdle }` |

#### Browser Domain Extraction Logic

- Check if `processName` is in `BROWSER_PROCESSES = ['chrome.exe', 'msedge.exe', 'firefox.exe', 'brave.exe']`.
- If yes: strip the browser suffix from the title (e.g., strip `" - Google Chrome"` from end).
- Run the remaining title through `DOMAIN_KEYWORDS` map (e.g., if title contains `"YouTube"`, domain = `"youtube.com"`).
- If no keyword match, `domain = null`; `displayTitle` = cleaned title truncated to 40 chars.

#### App Name Normalisation

- `PROCESS_NAME_MAP`: `{ 'Code.exe': 'VS Code', 'chrome.exe': 'Google Chrome', ... }`
- If not in map: strip `.exe`, capitalise first letter. `"slack.exe"` → `"Slack"`.

---

### `src/categorisation/engine.js`

Pure function. Loads both category files on startup, re-loads `user_categories.json` on `fs.watch` change.

| Export | Input | Output |
|---|---|---|
| `categorise(parsed)` | `{ appName, domain }` | `'productive'` \| `'neutral'` \| `'distracting'` |
| `reloadUserRules()` | `void` | Re-reads `user_categories.json` from disk |

#### Resolution Order (hardcoded, do not change)

1. User overrides: check `domain` in `user_categories.json`, then `appName` (lowercase).
2. Default rules: check `domain` in `default_categories.json`, then `processName`.
3. Fallback: return `'neutral'`.

> ✅ Because the widget queries the in-memory aggregator (not disk), changing a category rule takes effect at the next aggregator refresh cycle, not immediately. This is fine for v1.

---

### `src/storage/writer.js`

Handles all disk writes. The only module allowed to write to `%APPDATA%\ScreenSense\data\`.

| Export | Responsibility |
|---|---|
| `appendSession(session)` | Adds a completed session object to the in-memory buffer for the current day |
| `flush()` | Atomically writes the buffer to `YYYY-MM-DD.json` (write temp file → `fs.rename`) |
| `scheduleFlush(intervalMs)` | Sets up `setInterval` calling `flush()`. Call once on startup. |
| `closeDay()` | Flushes current buffer, resets it, updates the date key to tomorrow |

#### Atomic Write Pattern

```javascript
async function flush() {
  const tmpPath = filePath + '.tmp';
  await fs.promises.writeFile(tmpPath, JSON.stringify(dayBuffer, null, 2));
  await fs.promises.rename(tmpPath, filePath); // atomic on same partition
}
```

> ⚠️ The write buffer is the sessions array for today. On flush, write the **entire file** (not append). This is safe at the expected file sizes (<500 KB) and eliminates partial-write bugs.

---

### `src/storage/rollover.js`

Single responsibility: detect midnight and trigger day change.

| Export | Responsibility |
|---|---|
| `startRolloverWatch(writerRef, aggregatorRef)` | Sets up a `setInterval` that checks if the calendar date has changed. On change: calls `writer.closeDay()` and `aggregator.reset()`. |

> ⚠️ Check interval: every **30 seconds**. Not every 1 second — that wastes cycles for an event that happens once per day. Compare `new Date().toISOString().slice(0,10)` against stored date string.

---

### `src/aggregator.js`

The single source of truth for the widget. Holds all in-memory stats. This is the most central module — everything writes to it, the IPC reads from it.

| Function | Responsibility |
|---|---|
| `recordTick(parsed, category)` | Called every 1s (non-idle). Increments totals for app/domain/category. |
| `getSnapshot()` | Returns a plain object: `{ totalMs, currentApp, top3, productiveMs, neutralMs, distractingMs }`. Called every 5s by IPC. |
| `reset()` | Clears all accumulators. Called by rollover at midnight. |
| `getCurrentApp()` | Returns `{ appName, domain, category, elapsedMs }` for current session. |

#### Internal State Shape

```javascript
const state = {
  date: '2025-04-12',
  totalMs: 0,
  productiveMs: 0, neutralMs: 0, distractingMs: 0,
  byApp: new Map(),    // appName → { ms, category }
  byDomain: new Map(), // domain  → { ms, category }
  currentApp: null,    // { appName, domain, category, startedAt }
};
```

---

### `src/ipc.js`

Registers all `ipcMain` handlers and owns the 5-second push interval to the renderer.

| Channel | Direction | Handler |
|---|---|---|
| `stats:update` | Main → Renderer (push) | `setInterval` calls `aggregator.getSnapshot()` and sends to widget window every 5s |
| `widget:position` | Renderer → Main | Saves `{x,y}` to `settings.json` |
| `widget:collapse` | Renderer → Main | Saves `{ collapsed }` to `settings.json` |
| `tracking:pause` | Tray → Main | Sets a global `isPaused` flag; poller checks this flag |
| `app:version` | Renderer → Main | Returns `app.getVersion()` — useful for widget footer |

> ⚠️ Do not put business logic in `ipc.js`. It is a thin dispatch layer — it calls functions on other modules, never implements logic itself.

---

### `src/tray.js`

Creates the system tray icon and context menu. Minimal module.

| Menu Item | Action |
|---|---|
| Show / Hide Widget | Calls `win.show()` / `win.hide()` on the widget `BrowserWindow` |
| Pause / Resume Tracking | Emits `tracking:pause` IPC event; updates menu item label |
| Open Data Folder | `shell.openPath(app.getPath('userData') + '/data')` |
| Quit | `app.quit()` |

---

### `widget/` — Renderer (HTML + Vanilla JS + CSS)

No framework. No bundler. Three files. Load directly via `loadFile()` in Electron.

#### `widget.js` responsibilities

- Listen on `ipcRenderer` for `stats:update` events.
- Update DOM elements with new stats data.
- Implement drag: `mousedown` → `mousemove` → `mouseup` on the widget container, send `widget:position` IPC on `mouseup`.
- Implement collapse toggle: double-click or button click, send `widget:collapse` IPC.
- No `fetch()`, no `localStorage`, no external libraries.

#### `widget.css` responsibilities

- Two layout classes: `.widget-expanded` and `.widget-collapsed`. Toggle between them via JS `className` swap.
- Category colour variables: `--color-productive`, `--color-neutral`, `--color-distracting`.
- Semi-transparent background: `rgba(15, 32, 68, 0.88)` with `backdrop-filter: blur(8px)`.
- Single font: `system-ui` (no Google Fonts — avoids network request on load).

> ✅ Design the widget in a regular browser first using hardcoded JSON data. When it looks right, wire up the IPC. This separates UI work from Electron plumbing.

---

### `main.js`

Electron entry point. Orchestrates all modules. Should be thin — no business logic.

#### Startup Sequence (order matters)

1. `app.on('ready')`: load `settings.json` (or write defaults if missing).
2. Ensure `%APPDATA%/ScreenSense/data/` directory exists (`fs.mkdirSync` with `recursive: true`).
3. Create `BrowserWindow` for widget (`alwaysOnTop: true`, `frame: false`, `transparent: true`, `focusable: false`, `skipTaskbar: true`).
4. `loadFile('widget/index.html')`.
5. Register tray (`tray.js`).
6. Wire IPC channels (`ipc.js`).
7. Start Worker thread (`poller.js`) with idle threshold from settings.
8. Start storage flush schedule (`writer.scheduleFlush(30000)`).
9. Start rollover watcher (`rollover.startRolloverWatch()`).
10. Set up Windows startup registry key if `autostart_enabled`.

#### Worker Thread Message Handler

```javascript
worker.on('message', (msg) => {
  if (msg.type === 'idle') { /* do nothing, don't accumulate time */ return; }
  if (msg.type === 'window') {
    const parsed = parser.parse(msg.raw);
    const category = engine.categorise(parsed);
    aggregator.recordTick(parsed, category);
    // If session changed: writer.appendSession(closedSession)
  }
});
```

---

## 4. Module Dependency Map

Read this as: left column cannot be started until all modules in the right column are complete and tested.

| Module | Hard Dependencies | Optional / Peer |
|---|---|---|
| `poller.js` | None — builds on Node.js built-ins | — |
| `idle.js` | None | `poller.js` calls it |
| `parser.js` | None (pure functions) | — |
| `default_categories.json` | None (data file) | — |
| `engine.js` | `parser.js` (for types), `default_categories.json` | `user_categories.json` (optional override file) |
| `writer.js` | None (pure `fs` calls) | `engine.js` output used as input |
| `rollover.js` | `writer.js` | `aggregator.js` |
| `aggregator.js` | `categorisation/engine.js` | — |
| `ipc.js` | `aggregator.js` | `writer.js` (for pause) |
| `tray.js` | `main.js` BrowserWindow ref | `ipc.js` (for pause toggle) |
| `widget.js` | `ipc.js` (IPC channel must exist) | — |
| `main.js` | All of the above | — |

### npm Dependencies (keep this list short)

| Package | Purpose | Required? |
|---|---|---|
| `electron` | App shell | Yes |
| `electron-builder` | Packaging to `.exe` installer | Yes (dev) |
| `electron-rebuild` | Recompile native addons for Electron ABI | Yes (dev) |
| `node-ffi-napi` | Windows API access (`GetForegroundWindow`) | Optional in v1 — start with PowerShell fallback |
| `ref-napi` | Required peer of `node-ffi-napi` | Same as above |

> ⚠️ No lodash, no moment.js, no axios, no React, no TypeScript. Every dependency you add is a packaging risk on Windows. Node.js built-ins (`fs`, `path`, `child_process`, `worker_threads`) cover everything you need in v1.

---

## 5. V1 Simplifications — Deliberate Trade-offs

These are not hacks — they are correct engineering decisions for a solo one-week build. Each one has a clear upgrade path documented.

| Area | V1 Approach | Upgrade Path (v2) |
|---|---|---|
| Windows API | PowerShell subprocess via `child_process.execSync()`. ~50ms latency. | `node-ffi-napi` calling `GetForegroundWindow` directly. <1ms latency. |
| Lock screen detection | Run `query session` CLI every 30s to check session state. | Subscribe to `WM_WTSSESSION_CHANGE` via native addon. |
| Categorisation reload | File change detected by `fs.watch` on `user_categories.json`. Engine re-reads file synchronously. | Hot-reload with debounce; validate JSON before applying. |
| Settings UI | User edits `settings.json` in a text editor. App watches for file changes. | Minimal settings panel rendered in a second `BrowserWindow`. |
| Session end detection | When `processName` or `windowTitle` changes, close the previous session and open a new one. | Add dwell-time tolerance (2s same-title = merge). |
| Widget framework | Vanilla JS DOM manipulation. Direct `element.textContent = ...` calls. | Preact (3KB) if widget logic becomes complex. |
| Error handling | `try/catch` around PowerShell calls; log to `error.log`; continue polling. | Structured logging, Sentry-style local error store. |
| Multi-monitor | Save/restore widget position as `{x,y}`. Validate against `screen.getAllDisplays()` on startup. | Per-monitor position memory; detect monitor connect/disconnect events. |
| Midnight rollover | Detect date change via 30s poll (compare date string). Close day file and reset. | Schedule exact midnight event using `setTimeout(ms until midnight)`. |
| Historical data | Not in widget. JSON files exist on disk — user can open them. | Build `reader.js` + a separate history window. |

> ✅ Do not implement the "upgrade path" items during v1 build. Write a `// TODO: v2` comment and move on. The goal is a working app in 10 days, not a perfect one.

---

## 6. Phase-by-Phase Milestones

Each phase ends with a concrete, testable outcome. Do not start the next phase until the current one passes its test.

---

### Phase 1 — Project Scaffold + Windows API Proof `[ Days 1–2 ]`

**Goal: Electron app launches. You can read the active window title in the terminal.**

| Task | File(s) | Done When... |
|---|---|---|
| `npm init` + install electron + electron-builder | `package.json` | `npm start` opens a blank Electron window |
| Write `main.js` boilerplate | `main.js` | App starts, shows widget window placeholder |
| Create folder structure | All dirs | All directories exist, `.gitignore` in place |
| Write PowerShell poller prototype | `src/tracker/poller.js` | `console.log` prints active window every 1s in terminal |
| Test poller output across apps | `poller.js` | Chrome, VS Code, Slack all produce correct `processName` + `windowTitle` |
| Write `idle.js` skeleton | `src/tracker/idle.js` | `isIdle()` returns `true` when you walk away for 60s |
| Commit: "Phase 1 complete" | — | Git tag: `v0.1` |

> ⚠️ **Phase 1 end test:** Open YouTube in Chrome. Terminal should print: `{ processName: "chrome.exe", windowTitle: "YouTube - Google Chrome" }`. That's it. Nothing else.

---

### Phase 2 — Tracker + Storage Pipeline `[ Days 3–5 ]`

**Goal: Window events flow from poller → categorisation → aggregator → disk. No UI yet.**

| Task | File(s) | Done When... |
|---|---|---|
| Write `parser.js` + `PROCESS_NAME_MAP` | `src/tracker/parser.js` | `parse({ processName: "chrome.exe", windowTitle: "YouTube - Google Chrome" })` returns `{ appName: "Google Chrome", domain: "youtube.com" }` |
| Write `default_categories.json` | `resources/default_categories.json` | JSON file with 30+ entries across all three categories |
| Write `engine.js` | `src/categorisation/engine.js` | `categorise({ domain: "youtube.com" })` returns `"distracting"` |
| Write `writer.js` + atomic flush | `src/storage/writer.js` | After 30s, `YYYY-MM-DD.json` appears in `%APPDATA%/ScreenSense/data/` with correct structure |
| Write `aggregator.js` | `src/aggregator.js` | `getSnapshot()` returns `{ totalMs, top3, productiveMs, ... }` with real values |
| Write `rollover.js` | `src/storage/rollover.js` | Manually set system clock past midnight → new date file created, accumulator resets |
| Wire everything in `main.js` | `main.js` | Worker → parser → engine → aggregator → writer all connected |
| Commit: "Phase 2 complete" | — | Git tag: `v0.2` |

> ⚠️ **Phase 2 end test:** Run the app for 5 minutes, browse YouTube for 2 min, write code for 3 min. Open the JSON file manually. You should see sessions with correct `appName`, `domain`, `category`, and `duration`. Inspect with a JSON viewer.

---

### Phase 3 — Widget UI `[ Days 6–8 ]`

**Goal: Floating widget is visible, draggable, shows live data.**

| Task | File(s) | Done When... |
|---|---|---|
| Design widget HTML+CSS in browser | `widget/index.html`, `widget.css` | Widget looks correct with hardcoded JSON data. Open `index.html` in Chrome to verify. |
| Wire IPC in `main.js` | `src/ipc.js`, `main.js` | `setInterval` pushes snapshot to renderer every 5s |
| Write `widget.js` — receive IPC, update DOM | `widget/widget.js` | DOM updates with real data every 5s |
| Implement drag-to-reposition | `widget/widget.js` + `ipc.js` | Widget can be dragged; position survives app restart |
| Implement collapse/expand | `widget.js` + `widget.css` | Double-click toggles between expanded and collapsed views |
| Implement right-click context menu | `main.js` (`Menu.buildFromTemplate`) | Right-click shows: Pause \| Settings Folder \| Quit |
| Create system tray | `src/tray.js` | Tray icon appears; click shows menu; Quit closes app cleanly |
| Set `alwaysOnTop` + `focusable:false` | `main.js` BrowserWindow options | Widget stays above all windows; clicking it does not steal focus from VS Code |
| Commit: "Phase 3 complete" | — | Git tag: `v0.3` |

> ⚠️ **Phase 3 end test:** Run app, open YouTube, wait 5 seconds. Widget shows `"Google Chrome — youtube.com"` as current app. Productive/Distracting bar reflects actual usage. Drag widget — position persists after restarting.

---

### Phase 4 — Polish + Packaging `[ Days 9–10 ]`

**Goal: App runs on a clean Windows machine via an installer. Auto-starts on boot.**

| Task | File(s) | Done When... |
|---|---|---|
| Write `electron-builder.yml` | `electron-builder.yml` | `npm run build` produces a `.exe` installer in `dist/` |
| Add app icons | `resources/icon.ico`, `tray-icon.ico` | App and tray show correct icons (not Electron default) |
| Implement autostart registry write | `main.js` | After install + restart, app appears in Task Manager on startup |
| Implement `settings.json` defaults + `fs.watch` | `main.js` | Editing `settings.json` while app runs triggers reload within 1s |
| Implement `user_categories.json` override | `engine.js` + `main.js` | Adding `"youtube.com": "productive"` to `user_categories.json` changes widget categorisation |
| Test on a second machine or fresh VM | — | Installer works; app tracks correctly; no crashes |
| Performance check | — | Task Manager: CPU < 1%, Memory < 80MB after 30 min |
| Commit: "Phase 4 complete" | — | Git tag: `v1.0-rc1` |

> ⚠️ **Phase 4 end test:** Install the `.exe` on a machine that has never had the app. Start it. Within 10 seconds, the widget is visible, tracking is live, and the tray icon is present. Reboot — app auto-starts.

---

### Phase 5 — Buffer + Stabilisation `[ Days 11–14 ]`

**Goal: Use the app yourself for 3+ days. Fix what breaks. Ship v1.0.**

- Run the app as your daily driver for 3 days before calling it done.
- Fix any categorisation misses — update `default_categories.json`.
- Fix widget position edge cases (multi-monitor, after reboot).
- Fix any PowerShell timeout issues under load.
- Verify JSON files are clean after a full day (no corruption, correct totals).
- Verify midnight rollover works (either wait for it or mock the date).
- Final performance check: 8-hour session, check memory growth.
- Tag `v1.0` and write a 1-page README for yourself.

---

## 7. `default_categories.json` — Starter Ruleset

Build this file during Phase 2. It's a data file — edit it directly, no recompile needed. This starter set covers 90% of developer usage patterns.

> ⚠️ JSON structure: `{ "domains": { "youtube.com": "distracting", ... }, "processes": { "code": "productive", ... } }`. Keep all keys lowercase. Engine checks lowercased input against lowercased keys.

### Productive — Apps

| `processName` key | `appName` display |
|---|---|
| `code` | VS Code |
| `code - insiders` | VS Code Insiders |
| `idea64` | IntelliJ IDEA |
| `webstorm64` | WebStorm |
| `pycharm64` | PyCharm |
| `rider64` | Rider |
| `devenv` | Visual Studio |
| `cursor` | Cursor |
| `windsurf` | Windsurf |
| `cmd` | Terminal (CMD) |
| `powershell` | PowerShell |
| `windowsterminal` | Windows Terminal |
| `wt` | Windows Terminal |
| `postman` | Postman |
| `insomnia` | Insomnia |
| `dbeaver` | DBeaver |
| `datagrip64` | DataGrip |
| `slack` | Slack |
| `teams` | Microsoft Teams |
| `zoom` | Zoom |
| `discord` | Discord |
| `notion` | Notion |
| `obsidian` | Obsidian |

### Productive — Domains (browser window title match)

- `github.com`, `gitlab.com`, `bitbucket.org`
- `stackoverflow.com`, `developer.mozilla.org`, `docs.microsoft.com`
- `notion.so`, `confluence` (keyword match), `jira` (keyword match)
- `figma.com`, `miro.com`
- `chatgpt.com`, `claude.ai`, `perplexity.ai`
- `Linear`, `Asana` (keyword match in title)

### Distracting — Apps

| `processName` key | `appName` display |
|---|---|
| `steam` | Steam |
| `epicgameslauncher` | Epic Games |
| `leagueclient` | League of Legends |
| `valorant` | VALORANT |

### Distracting — Domains

- `youtube.com`, `twitch.tv`, `netflix.com`, `disneyplus.com`, `primevideo.com`
- `twitter.com`, `x.com`, `instagram.com`, `tiktok.com`, `facebook.com`, `reddit.com`
- `9gag.com`, `buzzfeed.com`

### Neutral (default fallback — no explicit entry needed)

- `explorer` (Windows Explorer), `snippingtool`, `mspaint`
- All browser sessions not matching a productive or distracting domain
- Any process not in either list

---

## 8. Pre-Ship Checklist

Run through this before tagging `v1.0`. Every item must be **Yes**.

| # | Check | How to Verify |
|---|---|---|
| 1 | App starts in < 2 seconds | Time from double-click to widget visible |
| 2 | CPU < 1% at idle (no window changes) | Task Manager, 15-min observation |
| 3 | Memory < 80 MB RSS | Task Manager Private Bytes column |
| 4 | JSON file is valid after 8h run | `JSON.parse(fs.readFileSync(file))` throws no error |
| 5 | Crash recovery: kill process → restart → data intact to last flush | `taskkill /IM screensense.exe /F`, then reopen |
| 6 | Widget does not steal focus from any app | Alt-Tab to VS Code, click widget — VS Code stays focused |
| 7 | Idle detection works (walk away 90s → time stops) | Manually verify via JSON session durations |
| 8 | App survives sleep/wake cycle without crash | Close lid, reopen, verify widget still shows |
| 9 | Midnight rollover creates new file | Change system clock past midnight in test |
| 10 | Category override in `user_categories.json` takes effect within 10s | Add override, wait, check widget colour |
| 11 | Auto-start works after reboot | Reboot machine, wait 30s, check Task Manager |
| 12 | Zero outbound network connections | Wireshark or Windows Firewall log — no external IPs |
| 13 | Installer works on clean machine | Test in VM with no Node.js / Electron installed |
| 14 | `error.log` captures and survives crashes | Induce crash, check log exists with traceback |

---

## 9. Quick Reference — Commands

### Development

```bash
npm start               # Run in dev mode
npm run start:debug     # Open DevTools in widget window
```

### Build & Package

```bash
npm run rebuild         # electron-rebuild (run after npm install)
npm run build           # electron-builder → dist/*.exe
npm run build:dir       # Unpacked build for testing without installer
```

### Inspect Runtime Data

```bash
# Open data folder from tray menu, or:
explorer %APPDATA%\ScreenSense\data

# View today's sessions (pretty-printed)
type %APPDATA%\ScreenSense\data\2025-04-12.json | python -m json.tool
```

### Reset Everything (nuclear option)

```bash
rmdir /s /q %APPDATA%\ScreenSense
# App recreates the folder and defaults on next start
```

### `package.json` Scripts

| Script | Command |
|---|---|
| `start` | `electron .` |
| `start:debug` | `electron . --inspect` |
| `rebuild` | `electron-rebuild` |
| `build` | `electron-builder` |
| `build:dir` | `electron-builder --dir` |
| `postinstall` | `electron-rebuild` |