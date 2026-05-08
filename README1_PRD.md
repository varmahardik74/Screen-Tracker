# ScreenSense — Desktop Screen-Time Tracker

**Product Requirements Document**
Version 1.0 • MVP Scope • April 2025

> Platform: Windows (Electron + Node.js)
> Storage: Local-only • No cloud • No auth

---

## Table of Contents

1. [Problem Statement](#1-problem-statement)
2. [Goals & Success Criteria](#2-goals--success-criteria)
3. [User Persona](#3-user-persona)
4. [User Stories](#4-user-stories)
5. [Functional Requirements](#5-functional-requirements)
6. [Non-Functional Requirements](#6-non-functional-requirements)
7. [System Architecture Overview](#7-system-architecture-overview)
8. [Data Model Design](#8-data-model-design)
9. [Key Technical Challenges & Risks](#9-key-technical-challenges--risks)
10. [MVP Scope vs. Future Scope](#10-mvp-scope-vs-future-scope)
11. [UX Principles](#11-ux-principles)
12. [Metrics — How to Evaluate Usefulness](#12-metrics--how-to-evaluate-usefulness)
13. [Appendix: Quick Reference](#appendix-quick-reference)

---

## 1. Problem Statement

### The Core Problem

Laptop users chronically underestimate how much time they spend on low-value or actively distracting activities — YouTube rabbit holes, endless news feeds, social media — because the desktop OS provides zero friction-free visibility into this behaviour.

Phones have Screen Time (iOS) and Digital Wellbeing (Android). Laptops have nothing equivalent that is lightweight, always visible, and doesn't require a subscription.

### Why Existing Solutions Fail

- **Browser extensions** only track browser tabs — they miss VS Code, Slack, games, Spotify.
- **RescueTime / ActivityWatch** are feature-heavy, cloud-dependent, or require significant setup. They overwhelm the user with dashboards instead of a simple daily reality check.
- **Windows built-in usage reports** are buried in Settings, never surfaced passively, and lack categorisation.
- **Task Manager** shows CPU usage, not time — wrong tool for the job.

### Root Cause

There is no always-visible, ambient display of how the user's time is actually being spent on their laptop today. The absence of passive feedback enables denial. A floating widget that says "2h 14m YouTube" is a pattern-breaker.

### Why This Is Worth Building

- Personal behaviour change requires awareness before willpower.
- The technical complexity is low-to-medium, making it a realistic side-project.
- Privacy is non-negotiable for this type of data — a local-first tool has a genuine advantage over SaaS competitors.

---

## 2. Goals & Success Criteria

### Primary Goals (MVP)

- Track every foreground application and window title with near-zero CPU overhead.
- Persist daily usage data locally without user intervention.
- Display a floating, always-on-top widget that gives an instant "reality check" without requiring the user to open any settings or dashboard.
- Categorise usage into Productive / Neutral / Distracting using an editable rule set.

### Success Criteria

| Criterion | Measurement | Target |
|---|---|---|
| Tracking accuracy | Manual spot-check vs widget | >95% time attributed correctly |
| CPU overhead | Task Manager baseline delta | <1% sustained CPU at idle |
| Memory footprint | Task Manager private bytes | <80 MB resident |
| App start-up time | Cold start to widget visible | <2 seconds |
| Data loss on crash | Kill process, recheck data | Max 30s of data lost |
| Subjective usefulness | Personal daily review | User changes behaviour within 2 weeks |

### Non-Goals (MVP)

- Blocking or limiting apps (parental controls).
- Cloud sync, accounts, or multi-device support.
- Mobile companion app.
- AI-driven insights or recommendations.
- Complex analytics dashboards, historical trend graphs, or reports.
- Multi-user support on a shared machine.

---

## 3. User Persona

### Persona: "The Self-Aware Developer"

| Attribute | Detail |
|---|---|
| Name | Arjun, 24 |
| Role | Junior software engineer at a mid-size startup |
| Primary device | Windows laptop, ~10–14h/day of screen time |
| Work style | Deep work in VS Code, Postman, Terminal + constant tab-switching to Slack, Chrome |
| Distraction pattern | Opens YouTube "for 10 min" — actually 90 min. Twitter/X while waiting for builds. Reddit rabbit holes. |
| Current coping | Occasional Pomodoro timer. Usually abandoned by noon. |
| What he wants | A simple visible reminder of where his time went — not a nag, not a blocker, just truth. |
| What he doesn't want | Another SaaS subscription. Another app that phones home. Complex setup. |

### Pain Points

- Ends the workday feeling unproductive without knowing why.
- Has no baseline data on actual vs perceived time distribution.
- Dislikes intrusive notifications or productivity guilt-tripping.
- Privacy-conscious — uncomfortable with tools that upload window titles to a server.

### Motivation

Arjun doesn't need the app to fix his behaviour — he needs it to give him honest, real-time data so he can fix it himself. The widget is a mirror, not a coach.

---

## 4. User Stories

### Tracking

- **US-01** As a user, I want the app to silently track which app I'm using and for how long, so I have accurate usage data without manual input.
- **US-02** As a user, I want window titles to be parsed for websites (e.g., "YouTube – Chrome"), so browser time is broken down by site, not just "Chrome: 5h".
- **US-03** As a user, I want tracking to pause when the machine is locked or the screen is off, so idle/sleeping time is not counted as usage.

### Widget Display

- **US-04** As a user, I want a floating widget always visible on my screen showing today's total screen time, so I never lose track of the day without opening anything.
- **US-05** As a user, I want the widget to show the currently active app and a top-3 activity list, so I can see at a glance what's consuming my time.
- **US-06** As a user, I want the widget to show a Productive vs Distracting time split, so I have a quick health score for my day.
- **US-07** As a user, I want to click-and-drag the widget to any corner of the screen, so it doesn't block my work area.
- **US-08** As a user, I want to collapse the widget to a minimal bar, so it takes minimal screen real estate when I'm focused.

### Categorisation

- **US-09** As a user, I want apps and sites pre-categorised into Productive/Neutral/Distracting out of the box, so the app is useful on day one without configuration.
- **US-10** As a user, I want to override any app's category via a simple settings file, so the categories reflect my personal context (e.g., YouTube is Productive for a video editor).

### Storage & Privacy

- **US-11** As a user, I want all data stored locally in a readable format, so I can inspect, export, or delete it at any time.
- **US-12** As a user, I want window titles stored only as-needed for categorisation, and not sent to any external service, so my activity remains private.

### System

- **US-13** As a user, I want the app to auto-start with Windows so I never have to remember to open it.
- **US-14** As a user, I want data to reset to zero at midnight so each day starts fresh.

---

## 5. Functional Requirements

### FR-1: Background Tracker Process

#### FR-1.1 Active Window Polling

- Poll the foreground window every 1 second using the Windows API (via `node-ffi-napi` or a native addon calling `GetForegroundWindow` + `GetWindowText`).
- Capture: process name (e.g., `chrome.exe`), window title, timestamp.
- If the same app+title is active for N consecutive polls, record as a single contiguous session rather than N separate 1-second events.

#### FR-1.2 Idle / Lock Detection

- Use `GetLastInputInfo` to detect user idle time. If idle > 60 seconds, do not count that period as usage.
- Listen for `WM_WTSSESSION_CHANGE` or monitor Lock workstation event to stop counting during lock screen.
- Configurable idle threshold in `settings.json` (default: 60s).

#### FR-1.3 Session Segmentation

- A "session" is a contiguous block of time on the same app+title with no idle gap > idle threshold.
- Sessions are the atomic unit of storage.

### FR-2: Window Title Parsing

#### FR-2.1 Browser Tab Extraction

- For `chrome.exe`, `msedge.exe`, `firefox.exe`, `brave.exe`: parse window title to extract the site/page.
- Chrome pattern: `<Page Title> - Google Chrome` → extract page title.
- Match against a domain keyword list to identify site: if title contains "YouTube", classify as `youtube.com`.
- Unknown browser tabs: classify under "Browser – Unknown".

#### FR-2.2 Title Sanitisation

- Strip PII-risk patterns: file paths, email addresses from titles before storage (regex-based).
- Store a `sanitised_title` alongside raw title. Sanitised title is used for display; raw title for categorisation only.

### FR-3: Categorisation Engine

#### FR-3.1 Rule Resolution Order

1. Check user overrides in `user_categories.json` (app-name or domain → category).
2. Check built-in rules in `default_categories.json`.
3. Fallback to `Neutral`.

#### FR-3.2 Default Category Map (Representative Samples)

| App / Domain | Default Category |
|---|---|
| VS Code, IntelliJ, Xcode, Terminal, Postman | Productive |
| Slack, Microsoft Teams, Zoom, Google Meet | Productive |
| Google Docs, Notion, Obsidian | Productive |
| YouTube, Netflix, Twitch, Disney+ | Distracting |
| Reddit, Twitter / X, Instagram, TikTok | Distracting |
| Chrome (unknown page) | Neutral |
| Spotify, VLC | Neutral |
| Steam, any .exe in Games folder | Distracting |
| Windows Explorer, Settings | Neutral |

#### FR-3.3 User Overrides

- File: `%APPDATA%/ScreenSense/user_categories.json`
- Schema: `{ "youtube.com": "productive", "slack": "neutral" }`
- Overrides are applied at query time, not at ingestion — so changing a rule retroactively updates all historical data.

### FR-4: Data Storage

#### FR-4.1 Session Log

- One JSON file per day: `%APPDATA%/ScreenSense/data/YYYY-MM-DD.json`
- Append-only during the day. Written atomically at session end (temp file + rename).

#### FR-4.2 Rollover

- At midnight (local time), close the current day's file and start a new one.
- Files older than 30 days are automatically deleted (configurable retention in `settings.json`).

### FR-5: Floating Widget

#### FR-5.1 Always-On-Top Window

- Electron `BrowserWindow` with `alwaysOnTop: true`, transparent frame, no taskbar icon.
- Rendered as a compact card (~300×200px default).
- Two states: **Expanded** (full card) and **Collapsed** (slim bar ~300×32px).

#### FR-5.2 Content — Expanded State

- **Row 1:** Total screen time today (HH:MM format).
- **Row 2:** Currently active app name + category colour dot.
- **Row 3–5:** Top 3 apps/sites today with time bar and duration.
- **Row 6:** Productive / Neutral / Distracting percentage bar.

#### FR-5.3 Content — Collapsed State

- Single line: total screen time + current app name. Click to expand.

#### FR-5.4 Widget Interactions

- **Drag:** click + drag anywhere on widget to reposition.
- **Collapse/expand:** double-click or dedicated button.
- **Right-click context menu:** Settings | Pause Tracking | Quit.
- Position is persisted in `settings.json` across restarts.

#### FR-5.5 Refresh Rate

- Widget UI updates every 5 seconds from the in-memory accumulator (not from disk).

### FR-6: System Tray

- App lives in system tray with a simple icon.
- Tray menu: Show Widget | Pause/Resume | Open Data Folder | Quit.
- Tracking status shown in tray tooltip: "ScreenSense – Tracking" or "ScreenSense – Paused".

### FR-7: Auto-Start

- On first launch, app writes itself to Windows startup registry key (`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`).
- Toggle in settings to disable auto-start.

### FR-8: Settings

- All settings stored in `%APPDATA%/ScreenSense/settings.json`.
- Editable directly (no GUI settings panel in MVP).
- Settings reloaded on file change (watch with `fs.watch`).
- Keys: `idle_threshold_seconds`, `data_retention_days`, `widget_position`, `widget_collapsed`, `autostart_enabled`.

---

## 6. Non-Functional Requirements

### Performance

- Tracker process: < 1% sustained CPU. Polling loop runs in a separate Node.js worker thread; main/renderer process is not blocked.
- Memory: < 80 MB RSS total (main + renderer). Daily JSON file capped at ~500 KB (pruned if sessions exceed 5,000/day).
- Widget render: 60 fps during drag; static render at rest (no animation loops).

### Reliability

- **Crash recovery:** tracker writes to disk every 30 seconds. Crash loses at most 30 seconds of data.
- JSON files are written atomically (write temp → rename) to prevent corruption.
- Uncaught exceptions in tracker worker are caught and logged to `%APPDATA%/ScreenSense/error.log`; tracker restarts automatically.
- App survives OS suspend/resume without data loss.

### Privacy

- Zero network requests. Electron's Node.js process must not initiate any outbound connection. Verified by blocking in Content Security Policy.
- Window titles are sanitised before persistence (strip file paths, email-like strings).
- No analytics, telemetry, or crash reporting to any external service.
- Data folder is user-writable and user-deletable at any time.

### Security

- Electron: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` in renderer.
- IPC between main and renderer uses typed channels with input validation.
- Settings file is parsed with `try/catch`; malformed JSON falls back to defaults.

### Compatibility

- Windows 10 (build 1903+) and Windows 11.
- Works correctly on multi-monitor setups (widget position is per-monitor).
- Works under high-DPI / 150% / 200% scaling without blurriness (use `devicePixelRatio` in renderer).

### Maintainability

- Tracker logic is fully decoupled from UI — it runs in a Worker thread and communicates only via structured messages.
- Category rules are data files (JSON), not code — no recompile needed to add a rule.
- Single entry point (`main.js`); clear module separation: `tracker/`, `storage/`, `widget/`, `tray/`.

---

## 7. System Architecture Overview

### Process Model

ScreenSense runs as a standard Electron application with three logical layers:

| Layer | Electron Context | Responsibility |
|---|---|---|
| Tracker Worker | Node.js Worker Thread (main process) | Polls foreground window via Windows API every 1s; emits session events |
| Main Process | Electron main (Node.js) | Owns tray, BrowserWindow lifecycle, IPC routing, storage writes, settings |
| Renderer Process | Chromium (sandboxed) | Widget UI only — receives data via IPC, no direct file access |

### Data Flow

1. Tracker Worker polls `GetForegroundWindow` every 1 second.
2. On app/title change: emits `{ app, title, startTs, endTs }` to Main Process via `workerData` message.
3. Main Process runs categorisation and appends session to in-memory daily accumulator.
4. Every 30 seconds, Main Process flushes accumulator to `YYYY-MM-DD.json` (atomic write).
5. Every 5 seconds, Main Process pushes aggregated stats to Renderer via IPC (`ipcMain.send`).
6. Renderer updates widget DOM from IPC payload — no disk access, no file system calls.

### Module Breakdown

| Module | Responsibility |
|---|---|
| `tracker/poller.js` | Worker thread: Windows API calls, idle detection, session segmentation |
| `tracker/parser.js` | Window title parsing, browser tab extraction, domain identification |
| `storage/writer.js` | Atomic JSON file writes, daily rollover, retention cleanup |
| `storage/reader.js` | Reads today's data for widget; used by aggregator |
| `categorisation/engine.js` | Rule resolution: user overrides → defaults → Neutral |
| `categorisation/rules/` | `default_categories.json`, `user_categories.json` |
| `widget/index.html` + `widget.js` | Floating widget renderer |
| `tray/tray.js` | System tray setup and context menu |
| `main.js` | Entry point: wires everything together |

### IPC Channels

| Channel | Direction | Payload |
|---|---|---|
| `stats:update` | Main → Renderer | `{ totalTime, currentApp, top3, productiveRatio, ... }` |
| `widget:collapse` | Renderer → Main | `{ collapsed: boolean }` |
| `widget:position` | Renderer → Main | `{ x, y }` |
| `tracking:pause` | Tray/Menu → Main | `{ paused: boolean }` |
| `settings:reload` | Main → Renderer | `{ settings object }` |

---

## 8. Data Model Design

### Daily Session File: `YYYY-MM-DD.json`

Each file is a JSON object containing metadata and a `sessions` array:

| Field | Type | Description |
|---|---|---|
| `date` | string (ISO date) | e.g. `'2025-04-12'` |
| `schema_version` | string | `'1.0'` — for future migrations |
| `sessions` | `Session[]` | Array of contiguous usage sessions, append-only |

### Session Object

| Field | Type | Required | Description |
|---|---|---|---|
| `id` | string (UUID v4) | Yes | Unique session identifier |
| `start_ts` | number (Unix ms) | Yes | Session start (milliseconds since epoch) |
| `end_ts` | number (Unix ms) | Yes | Session end; updated on each flush |
| `duration_ms` | number | Yes | Derived: `end_ts - start_ts` |
| `process_name` | string | Yes | e.g. `'chrome.exe'`, `'Code.exe'` |
| `window_title` | string | Yes | Raw window title (sanitised) |
| `app_name` | string | Yes | Display name: e.g. `'Google Chrome'`, `'VS Code'` |
| `domain` | string \| null | No | Parsed domain for browser sessions: `'youtube.com'` |
| `category` | enum | Yes | `'productive'` \| `'neutral'` \| `'distracting'` |
| `idle_excluded_ms` | number | Yes | Milliseconds excluded due to idle within session |

### Settings File: `settings.json`

| Key | Type | Default | Description |
|---|---|---|---|
| `idle_threshold_seconds` | number | `60` | Seconds of inactivity before tracking pauses |
| `data_retention_days` | number | `30` | Days to keep daily files before auto-delete |
| `widget_position` | `{ x, y }` | `{ x: 20, y: 20 }` | Last widget position on screen |
| `widget_collapsed` | boolean | `false` | Whether widget starts collapsed |
| `autostart_enabled` | boolean | `true` | Whether to run at Windows login |
| `poll_interval_ms` | number | `1000` | Active window polling interval |
| `flush_interval_ms` | number | `30000` | How often to write to disk |

### User Categories File: `user_categories.json`

Flat key-value map. Key is `process_name` (lowercase, no extension) or domain. Value is category string.

```json
{ "youtube.com": "productive", "slack": "neutral", "steam": "neutral" }
```

### In-Memory Accumulator (not persisted)

The Main Process maintains a live accumulator for the widget's 5-second refresh:

- `total_active_ms`: number — rolling total for today
- `by_app`: `Map<app_name, { duration_ms, category }>` — per-app totals
- `by_domain`: `Map<domain, { duration_ms, category }>` — per-domain totals for browsers
- `current_app`: `{ app_name, category, started_at }` — live session info
- `productive_ms`, `neutral_ms`, `distracting_ms`: derived totals

---

## 9. Key Technical Challenges & Risks

| Risk | Severity | Mitigation |
|---|---|---|
| Windows API access from Node.js: `GetForegroundWindow` requires native bindings. `node-ffi-napi` works but adds complexity and a native dependency. | High | Evaluate `edge.js` or a small compiled `.exe` helper as a fallback. Alternatively, use PowerShell `Get-Process` cmdlet polled via `child_process.exec` (higher latency, no native dep). |
| Electron re-signs / packaging with native addons: native `.node` files must be compiled per Electron ABI version. | High | Use `electron-rebuild` in the build pipeline. Pin Electron version tightly in `package.json`. |
| False idle detection: some apps (video playback, presentations) consume input without generating Windows input events. | Medium | Add an exception list in settings: apps in this list bypass idle detection (e.g., `vlc.exe`, `powerpnt.exe`). |
| Browser tab title parsing brittleness: Chrome, Edge, and Firefox all change their title format across versions. | Medium | Build a regex-per-browser map and add version-specific override capability. Log unparsed titles to `error.log`. |
| Midnight rollover during an active session: a session spanning midnight must be split across two day files. | Medium | Tracker emits a synthetic session-end event at `23:59:59.999` and restarts the new session at `00:00:00.000`. |
| JSON file growth: very long days with frequent window-switching could generate thousands of sessions. | Low | Cap sessions array at 5,000 entries/day. Merge adjacent sessions with same app+title shorter than 2s. |
| Multi-monitor widget position: widget may appear off-screen after a monitor is disconnected. | Low | On startup, validate widget position against current screen bounds using Electron's `screen.getAllDisplays()`; reset to primary monitor if out of bounds. |

---

## 10. MVP Scope vs. Future Scope

### MVP (v1.0) — Build This First

| Feature | In MVP? | Notes |
|---|---|---|
| Background tracking (app + title + time) | ✅ Yes | Core — without this nothing works |
| Idle detection + lock screen pause | ✅ Yes | Required for accurate data |
| Local JSON storage with daily rollover | ✅ Yes | Simple and inspectable |
| Rule-based categorisation (JSON config) | ✅ Yes | No UI, edit the file |
| Floating widget (expanded + collapsed) | ✅ Yes | The main UX surface |
| System tray with pause/quit | ✅ Yes | Required for background app |
| Auto-start with Windows | ✅ Yes | Otherwise user forgets it exists |
| Settings via JSON file (no GUI) | ✅ Yes | Acceptable for MVP |
| Browser tab domain parsing | ✅ Yes | Core for meaningful data |
| Multi-monitor position persistence | ✅ Yes | Polish — but needed to not annoy user |
| Settings GUI panel | ❌ No | Future — JSON is fine for now |
| Historical view (weekly/monthly) | ❌ No | Future — adds significant UI complexity |
| Pomodoro / focus mode integration | ❌ No | Future — scope creep risk |
| Goal setting & alerts | ❌ No | Future — needs more UX thought |
| Export to CSV/Excel | ❌ No | Future — JSON is readable enough |
| AI-based insights | ❌ No | Explicitly out of scope |
| Cloud sync or mobile companion | ❌ No | Explicitly out of scope |

### Future Scope (v2.0+)

- **Settings GUI:** a minimal settings panel inside the widget (category editor, threshold sliders).
- **Historical trends:** a separate window showing 7-day / 30-day usage charts (recharts or Chart.js).
- **Daily digest:** an end-of-day notification summarising the day's breakdown.
- **Focus mode:** a configurable block of time during which the widget turns red if a Distracting app is active.
- **Export:** one-click JSON or CSV export of any date range.
- **macOS port:** the tracker's Windows API calls would need to be replaced with macOS equivalents (Accessibility API).

---

## 11. UX Principles

Because the UI surface is minimal (one floating widget), every design decision must be deliberate. These principles are constraints, not suggestions.

### 1. Zero Interruption

The widget must never steal focus, never pop up dialogs, never flash notifications. It is a passive display. The user glances at it — it does not demand attention.

> Implementation: `BrowserWindow` with `focusable: false`. No `electron.dialog` usage in any runtime path.

### 2. Glanceability Over Completeness

The widget shows 5–6 data points max. A user must be able to absorb the key info in under 2 seconds without reading. This means: large numbers, colour coding, minimal labels, no tables.

> If you're adding a 7th data point to the widget, you're wrong.

### 3. Colour as the Primary Semantic Signal

- 🟢 **Green** = Productive time
- 🟡 **Yellow/Amber** = Neutral time
- 🔴 **Red** = Distracting time

These colours must be consistent across every element — the category dot, the time bar, the text.

### 4. Low Visual Weight

The widget must not feel like an app. It should feel like a sticky note. Use a semi-transparent background (`rgba` black or white at ~80% opacity), light font weights for body text, and a subtle drop shadow. No borders, no bright backgrounds.

### 5. Respect the User's Context

The widget must never be positioned where it is likely to block task-critical UI. Default position: top-right corner. The user can move it once; that position persists forever. Don't reset it on update.

### 6. Collapsed State Is the Resting State

Many users will want the widget collapsed 80% of the time, glancing at the full view occasionally. Design the collapsed bar first — it must be informative enough to stand alone (total time + current app).

### 7. No Guilt Design

The widget displays data neutrally. It does not use negative language ("You wasted 3 hours!"), red flashing, or shame-based copy. The user can draw their own conclusions. The app's job is honest measurement, not behavioural judgement.

---

## 12. Metrics — How to Evaluate Usefulness

### Technical Health Metrics (check weekly)

| Metric | How to Measure | Acceptable |
|---|---|---|
| CPU usage (idle) | Task Manager, 30-min observation | < 1% sustained |
| Memory (RSS) | Task Manager Private Bytes | < 80 MB |
| Data loss events | Check `error.log` | 0 per week |
| Sessions/day count | Inspect JSON file, count entries | < 5,000 |
| Tracking gap (missed time) | Compare total tracked vs hours awake | < 3% untracked |

### Behaviour Change Metrics (check after 2 weeks)

| Metric | Measurement Method | Success Threshold |
|---|---|---|
| Distracting time per day | Average from daily JSON files | User-defined goal (e.g. < 1h/day) |
| Productive/Distracting ratio | Sum totals over rolling 7 days | Trending improvement over baseline week |
| Widget glance frequency | Self-reported — did you look at it today? | User looks at it at least 3x/day |
| Subjective awareness | Weekly self-assessment (1–5 scale) | Score ≥ 4/5 by week 3 |
| Behaviour change event | Did the widget cause you to close a distracting app? | At least 1 event per day by week 2 |

### Product Quality Signals

- Does the app survive a full working day without crashing? (Yes/No per day)
- Is the widget still in a useful position at end of day, or did it get in the way? (feedback loop)
- Are categories accurate enough that the user trusts the data without manually verifying? (trust signal)

### Definition of MVP Success

> The MVP is successful if, after 14 days of daily use, the user can accurately predict their top-3 time consumers before opening the widget — because the widget has calibrated their intuition. That is the product's ultimate job.

---

## Appendix: Quick Reference

### Key File Paths (Windows)

| File | Path |
|---|---|
| Daily data | `%APPDATA%\ScreenSense\data\YYYY-MM-DD.json` |
| Settings | `%APPDATA%\ScreenSense\settings.json` |
| User categories | `%APPDATA%\ScreenSense\user_categories.json` |
| Error log | `%APPDATA%\ScreenSense\error.log` |
| Default categories | `<app_dir>\resources\default_categories.json` |

### Tech Stack

| Component | Technology |
|---|---|
| App shell | Electron (latest stable) |
| Backend logic | Node.js (Electron bundled) |
| Windows API | `node-ffi-napi` or native `.node` addon |
| UI framework | Vanilla JS + CSS (no React — keeps bundle tiny) |
| Storage | JSON files (`fs` module, atomic writes) |
| Build & packaging | `electron-builder` (NSIS installer for Windows) |
| Native rebuild | `electron-rebuild` |

### Category Enum Values

| Value | Colour | Hex |
|---|---|---|
| `'productive'` | Green | `#22C55E` |
| `'neutral'` | Amber | `#F59E0B` |
| `'distracting'` | Red | `#EF4444` |
