# ScreenSense

ScreenSense is a local-first desktop screen-time tracker for Windows. It runs as an Electron app, polls the active foreground window, categorises activity, stores usage locally, and shows a small always-on-top widget for the current day.

Current project stage: Phase 3

GitHub status: the Phase 3 code has been pushed to the GitHub repository on the `main` branch. The local development branch is `phase3`, which tracks `origin/main`.

Repository: https://github.com/varmahardik74/Screen-Tracker

## What It Does

- Tracks the currently active app and window title on Windows.
- Parses browser and application activity into cleaner labels.
- Categorises activity as productive, neutral, or distracting.
- Aggregates daily usage totals.
- Writes local usage data without cloud sync or accounts.
- Shows a floating Electron widget with today's activity summary.
- Provides tray controls for pause, resume, widget visibility, and quit.

## Current Phase 3 Status

Phase 3 focuses on making the app usable as a running desktop tracker:

- Main Electron process wiring is in place.
- Poller, parser, categorisation, aggregation, and storage modules are connected.
- Widget IPC is available through a preload bridge.
- Tray menu controls are available.
- Category rules live in `resources/default_categories.json`.
- `node_modules/` is intentionally ignored and not committed to Git.

See `PROJECT_LOG.md` for the detailed phase-by-phase implementation notes.

## Project Structure

```text
.
|-- main.js
|-- get-active-window.ps1
|-- package.json
|-- resources/
|   `-- default_categories.json
|-- src/
|   |-- aggregator.js
|   |-- categorisation/
|   |-- storage/
|   |-- tracker/
|   |-- ipc.js
|   |-- settings.js
|   |-- time.js
|   `-- tray.js
`-- widget/
    |-- index.html
    |-- preload.js
    |-- widget.css
    `-- widget.js
```

## Setup

Install dependencies:

```bash
npm install
```

Run the app:

```bash
npm start
```

Build the app:

```bash
npm run build
```

## Git Notes

Do not commit generated dependency or build output folders:

- `node_modules/`
- `dist/`
- Electron binary files such as `*.exe` and `*.dll`

The repository keeps `package.json` and `package-lock.json`, so dependencies can be restored with `npm install`.

## Known Limitations

- No idle detection yet.
- No lock-screen pause yet.
- No auto-start yet.
- Pause state is runtime-only.
- Tray icon is still placeholder-level.
- No historical dashboard yet.
- `parseActivity.js` is legacy and should eventually be removed.

## Planning Documents

- `README1_PRD.md`: product requirements document.
- `README2_plan.md`: implementation plan.
- `PROJECT_LOG.md`: current implementation log and phase history.
