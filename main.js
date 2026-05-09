'use strict';

const { app, BrowserWindow, Menu, shell, screen } = require('electron');
const path = require('path');
const { createAggregator } = require('./src/aggregator');
const { createCategoriser } = require('./src/categorisation/engine');
const { registerIpc } = require('./src/ipc');
const { createSettingsStore } = require('./src/settings');
const { createWriter } = require('./src/storage/writer');
const { startRolloverWatch } = require('./src/storage/rollover');
const { createTray } = require('./src/tray');
const { parse } = require('./src/tracker/parser');
const { startPolling } = require('./src/tracker/poller');

const EXPANDED_SIZE = { width: 340, height: 270 };
const COLLAPSED_SIZE = { width: 320, height: 44 };

let mainWindow = null;
let poller = null;
let rolloverWatch = null;
let ipcBridge = null;
let trayController = null;
let writer = null;
let aggregator = null;
let categoriser = null;
let categoryRulesWatch = null;
let settingsStore = null;
let isPaused = false;
let isQuitting = false;

function logInfo(type, payload) {
  console.log(JSON.stringify({ type, ...payload }));
}

function logError(type, payload) {
  console.error(JSON.stringify({ type, ...payload }));
}

function getWidgetSize(collapsed) {
  return collapsed ? COLLAPSED_SIZE : EXPANDED_SIZE;
}

function getDefaultWidgetPosition(size) {
  const display = screen.getPrimaryDisplay();
  const workArea = display.workArea;

  return {
    x: Math.round(workArea.x + workArea.width - size.width - 20),
    y: Math.round(workArea.y + 20)
  };
}

function positionIsVisible(position, size) {
  if (!position || typeof position.x !== 'number' || typeof position.y !== 'number') return false;

  return screen.getAllDisplays().some((display) => {
    const area = display.workArea;
    return (
      position.x >= area.x &&
      position.y >= area.y &&
      position.x + size.width <= area.x + area.width &&
      position.y + size.height <= area.y + area.height
    );
  });
}

function resolveWidgetBounds() {
  const settings = settingsStore.get();
  const size = getWidgetSize(false);
  const savedPosition = settings.widget_position;
  const position = positionIsVisible(savedPosition, size)
    ? savedPosition
    : getDefaultWidgetPosition(size);

  return {
    ...size,
    ...position
  };
}

function persistWidgetPosition() {
  if (!mainWindow || mainWindow.isDestroyed() || !settingsStore) return;
  const [x, y] = mainWindow.getPosition();
  settingsStore.update({ widget_position: { x, y } });
}

function setCollapsed(collapsed) {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  const size = getWidgetSize(collapsed);
  const [x, y] = mainWindow.getPosition();
  mainWindow.setBounds({ x, y, width: size.width, height: size.height }, false);
  settingsStore.update({ widget_collapsed: collapsed });
  persistWidgetPosition();
}

function setPaused(paused) {
  isPaused = paused;
  if (trayController) trayController.refresh();
}

function openDataFolder() {
  return shell.openPath(path.join(app.getPath('userData'), 'data'));
}

function createWidgetWindow() {
  const bounds = resolveWidgetBounds();

  mainWindow = new BrowserWindow({
    ...bounds,
    title: 'ScreenSense',
    alwaysOnTop: true,
    frame: false,
    transparent: true,
    focusable: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'widget', 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true
    }
  });

  mainWindow.setAlwaysOnTop(true, 'floating');
  mainWindow.loadFile(path.join(__dirname, 'widget', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.showInactive();
  });

  mainWindow.on('moved', persistWidgetPosition);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function isOwnWindow(rawWindow) {
  const processName = String(rawWindow && rawWindow.processName || '').toLowerCase();
  const title = String(rawWindow && rawWindow.windowTitle || '').toLowerCase();

  return (
    (processName === 'electron.exe' || processName === 'screensense.exe') &&
    title.includes('screensense')
  );
}

function createRuntimeServices() {
  const userDataDir = app.getPath('userData');

  settingsStore = createSettingsStore({ userDataDir });
  const settings = settingsStore.update({ widget_collapsed: false });

  writer = createWriter({
    dataDir: path.join(userDataDir, 'data')
  });

  aggregator = createAggregator();

  categoriser = createCategoriser({
    defaultRulesPath: path.join(__dirname, 'resources', 'default_categories.json'),
    userRulesPath: path.join(userDataDir, 'user_categories.json')
  });

  categoryRulesWatch = categoriser.watchUserRules({
    onReload: () => logInfo('category-rules-reloaded', { timestamp: Date.now() }),
    onError: (error) => logError('category-rules-watch-error', {
      timestamp: Date.now(),
      error: error && error.message ? error.message : 'unknown'
    })
  });

  writer.scheduleFlush(settings.flush_interval_ms);
  rolloverWatch = startRolloverWatch({ writer, aggregator });
}

function recordActivity(rawWindow) {
  if (isPaused) return;
  if (isOwnWindow(rawWindow)) return;

  const parsed = parse(rawWindow);
  const category = categoriser.categorise(parsed);
  const closedSessions = aggregator.recordTick(parsed, category, rawWindow.timestamp);

  for (const session of closedSessions) {
    const storedSession = writer.appendSession(session);
    if (storedSession) {
      logInfo('session-closed', {
        appName: storedSession.app_name,
        domain: storedSession.domain,
        category: storedSession.category,
        durationMs: storedSession.duration_ms
      });
    }
  }

  if (ipcBridge) ipcBridge.sendStats();
}

function startWindowTracking() {
  if (process.platform !== 'win32') {
    console.warn('Active window polling is implemented for Windows only. Poller not started.');
    return;
  }

  const settings = settingsStore.get();

  poller = startPolling({
    intervalMs: settings.poll_interval_ms,
    onWindow: recordActivity,
    onError: (error) => logError('poller-error', { timestamp: Date.now(), ...error })
  });
}

function createContextMenu() {
  return Menu.buildFromTemplate([
    {
      label: isPaused ? 'Resume Tracking' : 'Pause Tracking',
      click: () => setPaused(!isPaused)
    },
    {
      label: 'Open Data Folder',
      click: openDataFolder
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => app.quit()
    }
  ]);
}

function createWidgetControls() {
  ipcBridge = registerIpc({
    win: mainWindow,
    aggregator,
    settingsStore,
    setCollapsed,
    setPaused,
    getPaused: () => isPaused
  });

  mainWindow.webContents.on('context-menu', () => {
    createContextMenu().popup({ window: mainWindow });
  });

  trayController = createTray({
    win: mainWindow,
    getPaused: () => isPaused,
    setPaused,
    openDataFolder,
    quit: () => app.quit()
  });
}

function shutdownRuntimeServices() {
  if (poller) {
    poller.stop();
    poller = null;
  }

  if (rolloverWatch) {
    rolloverWatch.stop();
    rolloverWatch = null;
  }

  if (ipcBridge) {
    ipcBridge.stop();
    ipcBridge = null;
  }

  if (trayController) {
    trayController.destroy();
    trayController = null;
  }

  if (categoryRulesWatch) {
    categoryRulesWatch.stop();
    categoryRulesWatch = null;
  }

  if (aggregator && writer) {
    const openSession = aggregator.closeCurrentSession(Date.now());
    if (openSession) writer.appendSession(openSession);
  }

  if (writer) {
    writer.stopFlushSchedule();
    writer.flush();
    writer = null;
  }
}

app.whenReady().then(() => {
  console.log('ScreenSense Phase 3 starting');
  createRuntimeServices();
  createWidgetWindow();
  createWidgetControls();
  startWindowTracking();
});

app.on('before-quit', () => {
  if (isQuitting) return;
  isQuitting = true;
  shutdownRuntimeServices();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (!mainWindow) {
    createWidgetWindow();
    createWidgetControls();
  }
});
