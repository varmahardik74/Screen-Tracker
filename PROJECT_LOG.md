# ScreenSense Project Log

This file is the learning and change log for the ScreenSense project. It records what was created, why it was created, how the pieces connect, and what each phase currently means.

Going forward, every new phase or meaningful change should update this file before moving on.

---

## Current Project Status

| Area | Status |
|---|---|
| Product idea | Defined in `README1_PRD.md` |
| Execution plan | Defined in `README2_plan.md` |
| Phase 1 | Complete |
| Phase 2 | Complete |
| Phase 3 | Complete |
| Phase 3.5 | Started: browser categorisation and user-rule reload stabilisation complete |
| Current app behavior | Electron app launches a floating widget, polls active Windows foreground app, parses/categorises activity, accumulates time, pushes live stats to the widget, and writes closed sessions to local JSON |

Important note: This log now covers everything actually built so far: the starting scaffold, Phase 1, Phase 2, Phase 3, and the first Phase 3.5 stabilisation pass.

---

## Project Goal

ScreenSense is a Windows desktop screen-time tracker.

The final MVP should:

- Track the currently active foreground application.
- Track the active window title.
- Parse browser windows into useful site/activity names.
- Categorise time as `productive`, `neutral`, or `distracting`.
- Store all data locally.
- Show a floating always-on-top widget.
- Avoid cloud, accounts, telemetry, or network calls.

The technical stack is intentionally small:

- Electron for the desktop app shell.
- Node.js for backend logic.
- PowerShell plus Win32 APIs for active-window detection in v1.
- Local JSON files for data storage.
- Vanilla HTML/CSS/JS for the UI.

---

## Starting Point Before Phase 1

The project started as a very small Electron app.

Initial important files:

| File | Original role |
|---|---|
| `package.json` | Minimal Electron package metadata and scripts |
| `package-lock.json` | Dependency lock file |
| `main.js` | Electron main process plus early active-window polling logic |
| `index.html` | Blank Electron page |
| `get-active-window.ps1` | PowerShell script for active-window detection |
| `parseActivity.js` | Early parser experiment from before the new architecture |
| `README1_PRD.md` | Product requirements document |
| `README2_plan.md` | Engineering execution plan |

The early `main.js` did too much. It created the Electron window, contained PowerShell script text, ran the poller, parsed output, and logged events. That was okay for a proof of concept, but not good enough as the project grows.

---

## Phase 1: Clean Project Scaffold And Active Window Proof

### Goal

Finish the app scaffold and prove that ScreenSense can read the active Windows foreground app/window.

Phase 1 was about structure, not full product behavior.

### What Was Added Or Changed

#### 1. Project metadata was renamed

Updated `package.json`:

- Changed package name from `minimal-electron-app` to `screensense`.
- Changed description to `Local-first desktop screen-time tracker for Windows`.
- Changed Electron Builder app ID to `com.screensense.app`.
- Changed product name to `ScreenSense`.
- Updated `npm start` to clear `ELECTRON_RUN_AS_NODE` before launching Electron:

```json
"start": "set ELECTRON_RUN_AS_NODE=& electron ."
```

Why this matters:

The local environment had `ELECTRON_RUN_AS_NODE=1`. When that variable is set, Electron behaves like plain Node.js, so `app.whenReady()` failed because Electron's `app` object was unavailable. Clearing it makes `npm start` launch the actual Electron runtime.

`package-lock.json` was also updated so the lock file package name matches `package.json`.

#### 2. Planned folders were created

Created:

```text
src/
src/tracker/
src/storage/
src/categorisation/
widget/
resources/
```

Why this matters:

The project plan says logic should be separated by responsibility:

- `tracker` owns active-window polling and parsing.
- `storage` owns local JSON persistence.
- `categorisation` owns category rules.
- `resources` holds bundled data files.
- `widget` will later hold the real floating UI.

This avoids a single giant `main.js`.

#### 3. Active-window polling moved into `src/tracker/poller.js`

Created `src/tracker/poller.js`.

Exports:

```js
fetchActiveWindow()
startPolling({ intervalMs, onWindow, onError })
```

What it does:

- Runs `get-active-window.ps1` using `child_process.execFile`.
- Reads the JSON printed by PowerShell.
- Normalises missing data:
  - Missing process becomes `unknown.exe`.
  - Missing window title becomes an empty string.
- Adds a JavaScript timestamp.
- Calls `onWindow(payload)` when a valid active-window payload exists.
- Calls `onError(error)` when the PowerShell command fails or returns invalid JSON.
- Returns a `stop()` handle so the app can stop polling during shutdown.

Example payload:

```json
{
  "processName": "chrome.exe",
  "windowTitle": "YouTube - Google Chrome",
  "timestamp": 1778279373199
}
```

Why this matters:

The poller is the data source of the whole app. It should only answer one question: "What window is active right now?" It should not categorise, store, or update UI.

#### 4. `main.js` became thinner

Phase 1 replaced the bulky `main.js` with orchestration-only code.

At the end of Phase 1, `main.js` was responsible for:

- Starting Electron.
- Creating a small placeholder window.
- Starting the poller on Windows.
- Logging active-window payloads.
- Stopping the poller when the app quits.

Why this matters:

In Electron, the main process is like the conductor of the app. It should wire modules together, but detailed business logic should live in modules.

#### 5. Placeholder UI was added

Updated `index.html`.

Instead of a blank page, it now shows a simple ScreenSense status screen.

Phase 1 message:

```text
Phase 1 scaffold is running. Active-window events are printed in the terminal.
```

Later, during Phase 2, this message was updated.

Why this matters:

The real floating widget is Phase 3. For now, the placeholder exists only to prove Electron launches correctly.

### Phase 1 Verification

Checks performed:

- `node --check main.js`
- `node --check src/tracker/poller.js`
- Direct PowerShell active-window test:

```powershell
powershell -ExecutionPolicy Bypass -File .\get-active-window.ps1
```

- Direct JavaScript poller test:

```js
fetchActiveWindow()
```

- Short Electron launch test.

Result:

Phase 1 passed. Electron launched, the poller module loaded, and active-window JSON was returned successfully.

---

## Phase 2: Tracker, Categorisation, Aggregation, And Storage

### Goal

Build the backend pipeline:

```text
poller -> parser -> categoriser -> aggregator -> writer
```

In simpler words:

1. Ask Windows which window is active.
2. Clean that raw data into a useful activity object.
3. Decide whether the activity is productive, neutral, or distracting.
4. Count time in memory.
5. Save completed sessions to daily JSON files.

### Important Phase 2 Design Change

`get-active-window.ps1` originally only printed output when the active window changed.

That was fine for Phase 1 logging, but it is not enough for time tracking.

For Phase 2, the script was changed to print the active window every time it runs.

Why this matters:

Time tracking needs repeated samples. If you stay in VS Code for 20 minutes, the app must still receive repeated ticks so it can count those 20 minutes.

---

## Phase 2 Files And Responsibilities

### `get-active-window.ps1`

Role:

PowerShell bridge between Node.js and Windows foreground-window APIs.

What it does:

- Uses `user32.dll` through PowerShell `Add-Type`.
- Calls `GetForegroundWindow()`.
- Gets the process ID for the active window.
- Gets the process name.
- Gets the window title.
- Prints JSON:

```json
{
  "processName": "Code.exe",
  "windowTitle": "main.js - Screen Tracker - Visual Studio Code"
}
```

Why PowerShell is used:

Native Windows API access from Node can require native modules like `node-ffi-napi`, which adds setup and packaging complexity. PowerShell is slower but good enough for the v1 MVP.

Current limitation:

It does not yet detect idle time or lock screen state. That is still a future improvement from the PRD.

---

### `src/tracker/poller.js`

Role:

Runs the PowerShell script repeatedly and emits active-window ticks.

Main functions:

```js
fetchActiveWindow()
startPolling({ intervalMs, onWindow, onError })
```

Current interval:

```js
POLL_INTERVAL_MS = 1000
```

So the app checks the active window about once per second.

Key behavior:

- Uses `execFile`, not one giant command string.
- Hides the PowerShell window with `windowsHide: true`.
- Has a timeout so a stuck PowerShell call cannot hang forever.
- Converts valid output into:

```js
{
  processName,
  windowTitle,
  timestamp
}
```

Learning note:

This module is an example of an adapter. It hides an ugly external system, PowerShell plus Win32 APIs, behind a clean JavaScript interface.

---

### `src/tracker/parser.js`

Role:

Turns raw active-window data into structured ScreenSense activity data.

Input example:

```js
{
  processName: 'chrome.exe',
  windowTitle: 'YouTube - Google Chrome'
}
```

Output example:

```js
{
  processName: 'chrome.exe',
  processKey: 'chrome',
  windowTitle: 'YouTube - Google Chrome',
  appName: 'Google Chrome',
  domain: 'youtube.com',
  displayTitle: 'YouTube'
}
```

Important logic:

- Normalises process names.
- Converts process names into user-friendly app names.
- Strips browser suffixes like ` - Google Chrome`.
- Detects known domains from browser titles.
- Sanitises titles by replacing:
  - Windows file paths with `[path]`
  - Email addresses with `[email]`
- Truncates long display titles.

Why this matters:

Windows gives low-level data. Users need human-friendly activity names. The parser is the translation layer.

---

### `resources/default_categories.json`

Role:

Built-in category rules.

Shape:

```json
{
  "domains": {
    "youtube.com": "distracting",
    "github.com": "productive"
  },
  "processes": {
    "code": "productive",
    "spotify": "neutral"
  }
}
```

Categories:

- `productive`
- `neutral`
- `distracting`

Examples:

- VS Code -> productive
- GitHub -> productive
- YouTube -> distracting
- Reddit -> distracting
- Spotify -> neutral
- Unknown browser pages -> neutral fallback

Why this matters:

Rules live in JSON instead of code so they can be edited without changing application logic.

---

### `src/categorisation/engine.js`

Role:

Decides which category an activity belongs to.

Main export:

```js
createCategoriser({ defaultRulesPath, userRulesPath })
```

Returned methods:

```js
categorise(parsed)
reloadUserRules()
```

Resolution order:

1. User override by domain.
2. User override by process key.
3. User override by app name.
4. Default rule by domain.
5. Default rule by process key.
6. Fallback to `neutral`.

User override file:

```text
%APPDATA%/ScreenSense/user_categories.json
```

Example override:

```json
{
  "youtube.com": "productive",
  "slack": "neutral"
}
```

Why this matters:

Different people use the same app differently. YouTube may be distracting for one person but productive for a video editor. The engine supports that without changing the stored history format.

---

### `src/time.js`

Role:

Small shared date helper.

Main function:

```js
formatLocalDate(date)
```

Output:

```text
YYYY-MM-DD
```

Why this matters:

Daily files should be based on the user's local day, not UTC. This helper keeps that logic consistent.

---

### `src/aggregator.js`

Role:

Keeps today's live time totals in memory.

Main export:

```js
createAggregator()
```

Returned methods:

```js
recordTick(parsed, category, timestamp)
closeCurrentSession(endTs)
getSnapshot()
reset(date)
```

Internal state tracks:

- Current date.
- Total active time.
- Productive time.
- Neutral time.
- Distracting time.
- Time by app.
- Time by domain.
- Time by activity.
- Current open session.
- Last tick timestamp.

Important concept: tick vs session

A tick is one sample:

```text
At 10:00:01, active window is VS Code.
```

A session is a continuous block:

```text
From 10:00:01 to 10:15:20, active window was VS Code.
```

How `recordTick()` works:

1. If there is no current session, open one.
2. If the same app/title is still active, add elapsed time to totals.
3. If the app/title changed, close the old session and open a new one.
4. Return any closed sessions so the writer can persist them.

Safety behavior:

The aggregator caps a single tick gap at `MAX_TICK_GAP_MS = 10000`.

Why this matters:

If the app freezes or the computer sleeps, we do not want one delayed tick to accidentally count hours of fake activity.

Current limitation:

Idle detection is not implemented yet, so time is counted whenever the same foreground window keeps appearing.

---

### `src/storage/writer.js`

Role:

Writes completed sessions to local daily JSON files.

Main export:

```js
createWriter({ dataDir })
```

Returned methods:

```js
appendSession(sessionInput)
flush()
scheduleFlush(intervalMs)
closeDay(nextDate)
stopFlushSchedule()
getCurrentDate()
```

Runtime data folder:

```text
%APPDATA%/ScreenSense/data/
```

Daily file format:

```text
YYYY-MM-DD.json
```

Example persisted session:

```json
{
  "id": "uuid",
  "start_ts": 1778279800000,
  "end_ts": 1778279810000,
  "duration_ms": 10000,
  "process_name": "chrome.exe",
  "window_title": "YouTube - Google Chrome",
  "app_name": "Google Chrome",
  "domain": "youtube.com",
  "category": "distracting",
  "idle_excluded_ms": 0
}
```

Atomic write behavior:

`flush()` writes to:

```text
YYYY-MM-DD.json.tmp
```

Then renames it to:

```text
YYYY-MM-DD.json
```

Why this matters:

Atomic write patterns reduce the chance of corrupting the real data file if the app crashes during a write.

Current limitation:

Only closed sessions are appended immediately. The currently open session is saved on clean shutdown. Further hardening can make crash recovery better by periodically snapshotting the open session.

---

### `src/storage/rollover.js`

Role:

Detects when the local date changes and starts a new daily file.

Main export:

```js
startRolloverWatch({ writer, aggregator, intervalMs })
```

Behavior:

- Checks the local date every 30 seconds.
- If the date changed:
  - Flushes the old day.
  - Switches writer to the new day.
  - Resets aggregator totals.

Why this matters:

ScreenSense is a daily tracker. Midnight should create a new data file and reset today's widget totals.

---

### `main.js`

Role:

Electron main process and runtime orchestrator.

Current responsibilities:

- Start Electron.
- Create the placeholder window.
- Create runtime services:
  - writer
  - aggregator
  - categoriser
  - rollover watcher
- Start active-window polling.
- For each raw poller event:
  - Parse it.
  - Categorise it.
  - Record it in the aggregator.
  - Persist any sessions that closed.
  - Log activity ticks and closed sessions.
- On quit:
  - Stop poller.
  - Stop rollover watcher.
  - Close current open session.
  - Flush storage.

The core Phase 2 data path in `main.js` is:

```js
const parsed = parse(rawWindow);
const category = categoriser.categorise(parsed);
const closedSessions = aggregator.recordTick(parsed, category, rawWindow.timestamp);
```

Then closed sessions go to:

```js
writer.appendSession(session)
```

Why this matters:

`main.js` should coordinate modules, not hide all logic inside itself. This makes the project easier to understand, test, and extend.

---

### `index.html`

Role:

Temporary placeholder screen.

Current message:

```text
Phase 2 pipeline is running. Activity ticks are categorised, accumulated, and flushed to local JSON.
```

Why this matters:

The real floating widget is Phase 3. This file is currently only a visual sign that Electron opened correctly.

---

### `parseActivity.js`

Role:

Legacy early parser experiment.

Current status:

Still present, but no longer part of the Phase 2 pipeline.

Why it remains:

It was intentionally kept temporarily during Phase 1 because proper parsing moved into `src/tracker/parser.js` in Phase 2.

Recommended future action:

Remove it once we are confident no old code references it.

---

## Phase 3: Floating Widget, IPC, Settings, And Tray

### Goal

Build the first real user-facing surface for ScreenSense.

Phase 3 moves the project from "backend tracker that logs data" to "desktop widget that shows live activity."

The new runtime shape is:

```text
main process owns tracking/data
renderer process owns widget UI
preload.js exposes safe methods
IPC moves stats and actions between them
```

### What Was Added Or Changed

#### 1. Real widget files were added

Created:

```text
widget/index.html
widget/widget.css
widget/widget.js
widget/preload.js
```

The Electron window now loads:

```js
widget/index.html
```

The widget has two states:

- Expanded: total time, current activity, top activities, category split.
- Collapsed: total time and current activity in a slim bar.

#### 2. `widget/index.html`

Role:

Defines the widget DOM structure.

Main sections:

- Header with today's total tracked time.
- Pause button.
- Collapse button.
- Current activity row.
- Top activity list.
- Productive/neutral/distracting split bar.
- Collapsed compact view.

Why this matters:

HTML is the skeleton. It contains the elements JavaScript updates when new stats arrive.

#### 3. `widget/widget.css`

Role:

Controls the widget's visual design.

Important design decisions:

- Transparent Electron window with a semi-transparent dark widget body.
- 8px border radius, matching the UI guidance.
- Green = productive.
- Amber = neutral.
- Red = distracting.
- `-webkit-app-region: drag` lets the frameless Electron window be dragged.
- `.no-drag` keeps buttons clickable inside draggable areas.
- Text uses `text-overflow: ellipsis` to avoid layout overflow.

Why this matters:

Phase 3 is about glanceability. The widget should feel light and readable, not like a full dashboard.

#### 4. `widget/widget.js`

Role:

Renderer-side UI logic.

What it does:

- Calls `window.screensense.getInitialState()`.
- Receives live `stats:update` events.
- Formats durations like `0m`, `12m`, or `2h 05m`.
- Renders current activity.
- Renders top 3 activities.
- Updates the category split bar.
- Toggles collapsed/expanded state.
- Toggles pause/resume state.

Important learning point:

This file does not know how tracking works. It only knows how to draw data it receives.

#### 5. `widget/preload.js`

Role:

Safe bridge between the renderer and Electron main process.

Exposes this API:

```js
window.screensense = {
  getInitialState,
  setCollapsed,
  setPaused,
  openDataFolder,
  quit,
  onStatsUpdate
}
```

Why preload exists:

The renderer runs with:

```js
nodeIntegration: false
contextIsolation: true
sandbox: true
```

That means the widget page cannot directly call Node.js or Electron APIs. `preload.js` safely exposes only the tiny set of methods the UI needs.

#### 6. `src/ipc.js`

Role:

Registers IPC channels between main and renderer.

Channels/handlers added:

| Channel | Direction | Purpose |
|---|---|---|
| `widget:initial-state` | Renderer -> Main | Get settings and current stats on startup |
| `widget:collapse` | Renderer -> Main | Save collapsed state and resize window |
| `tracking:pause` | Renderer -> Main | Pause/resume activity recording |
| `data:open-folder` | Renderer -> Main | Open local data folder |
| `app:quit` | Renderer -> Main | Quit app |
| `stats:update` | Main -> Renderer | Push live stats every 5 seconds |

Why this matters:

IPC is the boundary between UI and backend. The widget asks for or receives data; the main process performs privileged work.

#### 7. `src/settings.js`

Role:

Persists app settings to:

```text
%APPDATA%/ScreenSense/settings.json
```

Current default settings:

```js
{
  idle_threshold_seconds: 60,
  data_retention_days: 30,
  widget_position: null,
  widget_collapsed: false,
  autostart_enabled: true,
  poll_interval_ms: 1000,
  flush_interval_ms: 30000
}
```

What Phase 3 uses now:

- `widget_position`
- `widget_collapsed`
- `poll_interval_ms`
- `flush_interval_ms`

Why this matters:

User preference should survive restarts. If the user drags the widget or collapses it, ScreenSense remembers.

#### 8. `src/tray.js`

Role:

Creates the system tray control surface.

Tray menu items:

- Show/Hide Widget.
- Pause/Resume Tracking.
- Open Data Folder.
- Quit.

Why this matters:

ScreenSense is a background desktop app. The tray gives the user a standard Windows place to control it.

#### 9. `main.js` was upgraded for Phase 3

`main.js` now creates a real floating widget window.

Important BrowserWindow behavior:

```js
alwaysOnTop: true
frame: false
transparent: true
resizable: false
skipTaskbar: true
show: false
```

It loads:

```js
widget/index.html
```

It also:

- Creates the settings store.
- Restores widget position if valid.
- Defaults the widget to top-right of the primary display.
- Saves widget position when moved.
- Resizes the window when collapsed/expanded.
- Registers IPC.
- Creates the tray.
- Adds right-click context menu.
- Pauses tracking when requested.
- Pushes stats to the widget.

### Phase 3 Runtime Data Flow

After Phase 3, live stats move like this:

```text
1. poller.js gets active window every second
2. main.js parses and categorises the tick
3. aggregator.js updates in-memory totals
4. ipc.js sends aggregator.getSnapshot() to the renderer
5. preload.js receives the IPC event safely
6. widget.js updates the HTML
7. widget.css controls how the state appears visually
```

User actions move the opposite direction:

```text
1. User clicks collapse or pause in widget
2. widget.js calls window.screensense.setCollapsed/setPaused
3. preload.js sends IPC to main
4. ipc.js receives the request
5. main.js updates settings or pause state
6. widget receives updated stats/settings
```

### Phase 3 Verification

Checks performed:

- `node --check main.js`
- `node --check src/ipc.js`
- `node --check src/settings.js`
- `node --check src/tray.js`
- `node --check widget/preload.js`
- `node --check widget/widget.js`
- Electron bounded launch test:

```text
electron phase3 launch ok
```

### Phase 3 Known Limitations

- No full visual screenshot verification yet.
- Pause state is runtime-only; it does not persist across restart.
- Tray uses a small generated placeholder icon, not the final app icon.
- No settings file watcher yet.
- No idle/lock detection yet.
- Root `index.html` remains from earlier scaffold but is no longer the active app UI.

---

## Phase 3 Stabilisation Pass: Widget Usability And Tracking Review

### Why This Pass Happened

After manually running the widget, screenshots showed several problems:

- Short tracked durations displayed as `0m`, which made the tracker look incorrect.
- The expanded widget was too short, so top activities and the category split overlapped.
- Collapsed mode could appear as a large blank dark area instead of a compact bar.
- Clicking or dragging the widget could make `Electron` appear as the active app, meaning the tracker was counting the ScreenSense dev window itself.

This means the correct next step was not Phase 4 packaging. The correct next step was Phase 3 stabilisation.

### Fixes Made

#### 1. Duration formatting now shows seconds

Updated `widget/widget.js`.

Before:

```text
45 seconds -> 0m
```

After:

```text
45 seconds -> 45s
```

Why this matters:

The tracking math may be correct, but if the UI rounds everything under one minute to `0m`, the user will naturally think tracking is broken.

#### 2. Expanded widget was made larger

Updated `main.js`.

Before:

```js
const EXPANDED_SIZE = { width: 320, height: 220 };
```

After:

```js
const EXPANDED_SIZE = { width: 340, height: 270 };
```

Why this matters:

The widget needs enough vertical room for:

- Total time.
- Current app.
- Top 3 activities.
- Category split bar.

The old height was too tight once real activity data appeared.

#### 3. Expanded CSS spacing was tightened

Updated `widget/widget.css`.

Changes included:

- Slightly smaller total-time heading.
- Smaller gaps.
- Smaller activity bars.
- Hidden overflow inside the top activity area.

Why this matters:

The widget should remain compact, but not so compact that labels overlap.

#### 4. Collapsed mode now has a real CSS height

Updated `widget/widget.css`.

Added:

```css
.widget.collapsed {
  height: 44px;
}
```

Also changed collapsed content to use a fixed 44px height.

Why this matters:

Even if the native Electron window resize is delayed, the widget itself should not paint a full dark rectangle.

#### 5. Collapse resize now uses `setBounds`

Updated `main.js`.

Before:

```js
mainWindow.setSize(width, height, false);
```

After:

```js
mainWindow.setBounds({ x, y, width, height }, false);
```

Why this matters:

For frameless transparent windows, `setBounds` is a more explicit way to resize while preserving position.

#### 6. Widget no longer steals focus

Updated `main.js`.

Added:

```js
focusable: false
```

Why this matters:

The PRD says the widget should be passive and should not steal focus. If it steals focus, Windows may report the widget/Electron process as active, which corrupts the user's activity data.

#### 7. ScreenSense ignores its own widget window

Updated `main.js`.

Added a guard that ignores active-window events when the reported process/title looks like the ScreenSense window itself.

Why this matters:

During development, Electron apps can show up as `electron.exe`. We do not want ScreenSense to count time spent on its own widget.

### Tracking Accuracy Clarification

ScreenSense tracks the foreground active window only.

It does not track two apps at the exact same time. For example:

- If YouTube is playing in the background but VS Code is focused, ScreenSense counts VS Code.
- If Chrome/YouTube is focused, ScreenSense counts YouTube.

This matches the PRD's foreground-app tracking model.

### Verification

Checks performed:

- `node --check main.js`
- `node --check widget/widget.js`
- `node --check src/aggregator.js`
- Focused aggregator timing test with one-second ticks:

```json
{
  "productiveMs": 31000,
  "distractingMs": 45000,
  "top3": [
    { "name": "youtube.com", "durationMs": 45000 },
    { "name": "VS Code", "durationMs": 31000 }
  ]
}
```

- Electron bounded launch test:

```text
electron phase3 stabilization launch ok
```

### Remaining Manual Check

Run `npm start` and verify manually:

- Clicking/dragging the widget should not make current activity become `Electron`.
- Collapse should become a 44px compact bar, not a large blank dark screen.
- Top activities should not overlap the category split bar.
- Short durations should display as seconds instead of `0m`.

---

## Phase 3 Stabilisation Pass 2: Collapsed Usability And Current Session Clarity

### Why This Pass Happened

Manual use showed two more issues:

- The app reopened in collapsed mode because `widget_collapsed` was persisted in settings.
- The collapsed bar had no visible button, so it felt like a plain dark draggable bar.
- The widget's big `Today` total could be misread as the current app's time. For example, after 2 minutes in VS Code and 1 minute on YouTube, the top total correctly says 3 minutes, but that looked like "YouTube: 3 minutes" while YouTube was current.

### Fixes Made

#### 1. Startup now forces expanded mode

Updated `main.js` and `widget/widget.js`.

On startup, the app now writes:

```js
widget_collapsed: false
```

The initial BrowserWindow bounds also use the expanded widget size, even if an older settings file had saved collapsed mode.

Why this matters:

During development and testing, reopening into a tiny collapsed bar is confusing. The user should see the full widget by default until collapsed behavior feels final.

#### 2. Collapsed mode now has an expand button

Updated:

- `widget/index.html`
- `widget/widget.css`
- `widget/widget.js`

Collapsed view now shows:

```text
[category dot] current activity current-session-time [+]
```

The `+` button expands the widget.

Why this matters:

Double-click expansion still exists, but a visible button makes the UI discoverable.

#### 3. Aggregator snapshot now exposes current-session timing

Updated `src/aggregator.js`.

`currentApp` now includes:

```js
sessionElapsedMs
activityTotalMs
```

Definitions:

- `sessionElapsedMs`: time spent in the currently active app/window since switching to it.
- `activityTotalMs`: total time spent in that current activity today.

Why this matters:

The widget can now show "current YouTube session: 1m" while still showing "today total: 3m".

#### 4. Widget current row now shows current-session duration

Updated:

- `widget/index.html`
- `widget/widget.js`
- `widget/widget.css`

The expanded current row now shows:

```text
Current
youtube.com
1m current session
```

The collapsed bar shows:

```text
youtube.com 1m [+]
```

Why this matters:

This separates total screen time from the current app's session time.

### Tracking Verification

Focused test:

- Simulated about 2 minutes in VS Code.
- Switched to YouTube.
- Simulated about 1 minute in YouTube.

Result:

```json
{
  "totalMs": 180000,
  "currentApp": {
    "domain": "youtube.com",
    "sessionElapsedMs": 59000,
    "activityTotalMs": 59000
  },
  "top3": [
    { "name": "VS Code", "durationMs": 121000 },
    { "name": "youtube.com", "durationMs": 59000 }
  ]
}
```

Interpretation:

- Total today: about 3 minutes.
- VS Code: about 2 minutes.
- YouTube: about 1 minute.
- Current YouTube session: about 1 minute.

So the backend is not adding VS Code time into YouTube time. The problem was the widget presentation, not the core activity accounting.

### Verification

Checks performed:

- `node --check src/aggregator.js`
- `node --check widget/widget.js`
- `node --check main.js`
- Electron bounded launch was not run for the latest startup-expanded change because the GUI launch approval was rejected by the environment. Manual verification with `npm start` is required.

---

## Phase 3.5: Browser Categorisation And Rule Reload Stabilisation

### Goal

Start the stabilisation pass before Phase 4 packaging.

The first priority was fixing what the widget screenshots showed:

- Chrome time was being grouped as `Google Chrome`.
- The domain was often `null`.
- Chrome therefore fell back to the `chrome` process rule, which is `neutral`.
- Learning sites such as `100x.dev` should count as `productive`.

### What The Screenshots Showed

The widget showed:

```text
Today: 25m
Top today:
Google Chrome: 19m
VS Code: 5m
23% productive
0% distracting
```

The terminal logs showed many closed sessions like:

```json
{"appName":"Google Chrome","domain":null,"category":"neutral"}
```

This confirmed the problem was not the widget drawing the wrong colour. The parser was not identifying the current browser site, so the categoriser only saw the browser process.

### Important Clarification

ScreenSense currently identifies browser activity from the active window title.

It does not yet read the real address-bar URL from Chrome, Edge, Brave, or Firefox. That means sites must be detectable from title keywords unless the browser URL extraction feature is added later.

For v1 stabilisation, the practical fix is:

1. Add known learning/dev site title keywords to the parser.
2. Add those domains to `default_categories.json`.
3. Make `user_categories.json` reload while the app runs, so custom fixes do not require restart.

### Files Changed

#### 1. `src/tracker/parser.js`

Added browser-title keyword detection for learning sites:

```text
100x.dev
100xdevs
100x
freeCodeCamp
Frontend Masters
Udemy
Coursera
```

These now map to domains such as:

```text
100x.dev
freecodecamp.org
frontendmasters.com
udemy.com
coursera.org
```

Why this matters:

If Chrome's active window title is something like:

```text
100xDevs - Google Chrome
```

the parser now returns:

```json
{
  "appName": "Google Chrome",
  "domain": "100x.dev"
}
```

#### 2. `resources/default_categories.json`

Added productive defaults:

```json
"100x.dev": "productive",
"freecodecamp.org": "productive",
"frontendmasters.com": "productive",
"udemy.com": "productive",
"coursera.org": "productive"
```

Why this matters:

Once the parser recognises a learning site domain, the categoriser can classify it as `productive` instead of falling back to neutral Chrome time.

#### 3. `src/categorisation/engine.js`

Added user-rule watching.

New methods:

```js
watchUserRules()
stopWatchingUserRules()
```

Behavior:

- Ensures `%APPDATA%/ScreenSense/user_categories.json` exists.
- Watches the containing directory for changes to that file.
- Debounces reloads.
- Calls `reloadUserRules()` after edits.

Why this matters:

If a site is miscategorised, the user can add an override like:

```json
{
  "100x.dev": "productive",
  "youtube.com": "productive"
}
```

and the app can apply that change without a restart.

#### 4. `main.js`

Wired the categoriser watcher into runtime startup and shutdown.

On startup:

```text
category-rules-reloaded
```

is logged when the user category file reloads.

On shutdown:

The watcher is stopped so no file watcher remains open after quit.

### Verification

Syntax checks passed:

```text
node --check main.js
node --check src/tracker/parser.js
node --check src/categorisation/engine.js
```

Parser test:

```text
100xDevs - Google Chrome -> domain: 100x.dev
100x.dev - Google Chrome -> domain: 100x.dev
Frontend Masters - Google Chrome -> domain: frontendmasters.com
Udemy - Google Chrome -> domain: udemy.com
```

Categoriser test:

```json
{
  "domain": "100x.dev",
  "category": "productive"
}
```

User-rule watcher test:

```text
reloaded distracting
```

This confirmed that editing a watched user rules file can reload category rules while the app is running.

### Remaining Phase 3.5 Work

- Manual `npm start` widget check after the parser/category changes.
- Confirm that a focused `100x.dev` Chrome tab appears as productive in the widget.
- Decide whether to add real browser URL extraction in v1 or keep title-based detection for now.
- Add settings reload watcher for `settings.json`.
- Add idle/lock detection or explicitly move it to the next stabilisation pass.
- Reduce noisy terminal logging before packaging.

---

## Current Runtime Data Flow

Here is what happens while ScreenSense runs:

```text
1. Electron starts main.js
2. main.js creates runtime services
3. main.js creates the floating widget window
4. ipc.js connects main process stats to widget renderer
5. poller.js runs get-active-window.ps1 every second
6. PowerShell returns processName + windowTitle
7. poller.js adds timestamp
8. main.js sends raw event to parser.js
9. parser.js creates appName/domain/displayTitle
10. engine.js assigns productive/neutral/distracting
11. aggregator.js updates in-memory totals
12. ipc.js pushes stats to widget.js
13. if the active app/title changed, aggregator closes the previous session
14. writer.js saves closed sessions to the daily JSON buffer
15. writer.js flushes the buffer to disk every 30 seconds
16. on quit, main.js closes the current session and flushes one last time
```

---

## Current Source Tree

Important project files after Phase 2:

```text
Screen Tracker/
  get-active-window.ps1
  index.html
  main.js
  package.json
  package-lock.json
  parseActivity.js
  PROJECT_LOG.md
  README1_PRD.md
  README2_plan.md

  resources/
    default_categories.json

  src/
    aggregator.js
    ipc.js
    settings.js
    time.js
    tray.js

    categorisation/
      engine.js

    storage/
      rollover.js
      writer.js

    tracker/
      parser.js
      poller.js

  widget/
    index.html
    preload.js
    widget.css
    widget.js
```

---

## Verification Completed So Far

Phase 1 checks:

- Electron launched successfully.
- Poller module loaded.
- PowerShell script returned valid JSON.
- Empty window title did not crash the app.

Phase 2 checks:

- `node --check` passed for:
  - `main.js`
  - `src/tracker/parser.js`
  - `src/tracker/poller.js`
  - `src/categorisation/engine.js`
  - `src/aggregator.js`
  - `src/storage/writer.js`
  - `src/storage/rollover.js`
  - `src/time.js`
- `resources/default_categories.json` parsed successfully.
- Parser test confirmed:

```text
YouTube - Google Chrome -> youtube.com
```

- Categoriser test confirmed:

```text
youtube.com -> distracting
```

- Storage pipeline test wrote a temporary JSON file with:
  - VS Code productive session.
  - YouTube distracting session.
- Electron Phase 2 launch test passed.

Phase 3 checks:

- `node --check` passed for:
  - `main.js`
  - `src/ipc.js`
  - `src/settings.js`
  - `src/tray.js`
  - `widget/preload.js`
  - `widget/widget.js`
- Electron Phase 3 launch test passed.
- Widget, preload, IPC, and tray startup did not crash during bounded launch.

---

## Known Current Limitations

These are not bugs in the current phase. They are planned future work.

- No idle detection yet.
- No lock-screen pause yet.
- No auto-start yet.
- No settings reload watcher yet.
- Pause state is runtime-only and does not persist across restart.
- Tray icon is a placeholder generated icon, not final branding.
- No full visual screenshot verification yet.
- No package installer configuration beyond basic Electron Builder metadata.
- No historical dashboard.
- No tests folder yet; verification has been done through focused Node commands.
- `parseActivity.js` is legacy and should eventually be removed.

---

## How To Think About The Architecture

ScreenSense is being built as small modules with single responsibilities.

| Module type | Question it answers |
|---|---|
| Poller | What is active right now? |
| Parser | What does this raw app/window mean? |
| Categoriser | Is this productive, neutral, or distracting? |
| Aggregator | How much time has been spent today? |
| Writer | How do we safely save this to disk? |
| Main process | How do all modules get wired together? |
| Widget | How will the user see this information? |

This style is easier to debug because each file has a narrow job.

---

## Future Logging Practice

Before starting each future phase:

1. Add a section named `Phase N: ...`.
2. State the goal of the phase.
3. List files added, changed, or removed.
4. Explain each new module in plain English.
5. Record the data flow changes.
6. Record verification commands and results.
7. Record known limitations left for later.

For Phase 4, this file should be updated with:

- Packaging config and build commands.
- App/tray icon assets.
- Autostart behavior.
- Settings reload behavior.
- Category override verification.
- Performance checks and packaging limitations.


// Some observations form user side:
> How do you indentify/differecitates what app/window is productive and what not 
> Can you load the currently runninng websites form chorme or any other browser like if i am using website called 100x.dev for learning web-dev so it should be considered in the productive section but right now it is marked in the yellow section 

// Some of my doubt 
> Where is the process data is being stored or all the data like if i want to review yesterdays log how can see it how is the storage or database build or managed ??
>

---

## GitHub Push Record - Phase 3

Date: 2026-05-09

Current project stage: Phase 3

Repository:

- `https://github.com/varmahardik74/Screen-Tracker.git`

Branch details:

- Local branch: `phase3`
- GitHub branch: `main`
- Tracking relationship: local `phase3` tracks `origin/main`

Push status:

- The current Phase 3 codebase was pushed to GitHub successfully.
- The pushed branch on GitHub is `main`.
- Commit pushed before the README update: `2b2436c` (`Prepare project for GitHub push`)

Large file cleanup done before push:

- `node_modules/` was removed from Git tracking.
- Old Git history was rewritten to remove committed dependency files.
- The oversized Electron binary under `node_modules/electron/dist/electron.exe` was kept out of Git.
- `node_modules/` remains available locally but is ignored by `.gitignore`.

Reason:

- GitHub blocks files larger than 100 MB.
- Dependencies should be restored with `npm install` from `package.json` and `package-lock.json`, not committed to the repository.
