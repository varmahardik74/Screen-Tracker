'use strict';

const { app, ipcMain, shell } = require('electron');
const path = require('path');

const STATS_INTERVAL_MS = 5000;

function registerIpc({ win, aggregator, settingsStore, setCollapsed, setPaused, getPaused }) {
  let statsTimer = null;

  function sendStats() {
    if (!win || win.isDestroyed()) return;

    win.webContents.send('stats:update', {
      ...aggregator.getSnapshot(),
      paused: getPaused()
    });
  }

  ipcMain.handle('widget:initial-state', () => ({
    settings: settingsStore.get(),
    stats: {
      ...aggregator.getSnapshot(),
      paused: getPaused()
    }
  }));

  ipcMain.handle('widget:collapse', (_event, payload) => {
    const collapsed = Boolean(payload && payload.collapsed);
    setCollapsed(collapsed);
    return settingsStore.get();
  });

  ipcMain.handle('tracking:pause', (_event, payload) => {
    const paused = Boolean(payload && payload.paused);
    setPaused(paused);
    sendStats();
    return { paused };
  });

  ipcMain.handle('data:open-folder', () => {
    const dataDir = path.join(app.getPath('userData'), 'data');
    return shell.openPath(dataDir);
  });

  ipcMain.handle('app:quit', () => {
    app.quit();
  });

  statsTimer = setInterval(sendStats, STATS_INTERVAL_MS);
  sendStats();

  return {
    sendStats,
    stop() {
      if (statsTimer) {
        clearInterval(statsTimer);
        statsTimer = null;
      }

      ipcMain.removeHandler('widget:initial-state');
      ipcMain.removeHandler('widget:collapse');
      ipcMain.removeHandler('tracking:pause');
      ipcMain.removeHandler('data:open-folder');
      ipcMain.removeHandler('app:quit');
    }
  };
}

module.exports = {
  registerIpc
};
