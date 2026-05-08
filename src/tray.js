'use strict';

const { Menu, Tray, nativeImage } = require('electron');

const TRAY_ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAKklEQVR42mP8z8Dwn4ECwESJ5lEDRg0YNWDUgFEDRg0YNWA0A1IMAAAmZQQhRJz2WQAAAABJRU5ErkJggg==';

function createTray({ win, getPaused, setPaused, openDataFolder, quit }) {
  const image = nativeImage.createFromDataURL(TRAY_ICON);
  const tray = new Tray(image);

  function buildMenu() {
    const visible = win && !win.isDestroyed() && win.isVisible();
    const paused = getPaused();

    return Menu.buildFromTemplate([
      {
        label: visible ? 'Hide Widget' : 'Show Widget',
        click: () => {
          if (!win || win.isDestroyed()) return;
          if (win.isVisible()) win.hide();
          else win.showInactive();
          tray.setContextMenu(buildMenu());
        }
      },
      {
        label: paused ? 'Resume Tracking' : 'Pause Tracking',
        click: () => {
          setPaused(!paused);
          tray.setToolTip(`ScreenSense - ${!paused ? 'Paused' : 'Tracking'}`);
          tray.setContextMenu(buildMenu());
        }
      },
      { type: 'separator' },
      {
        label: 'Open Data Folder',
        click: openDataFolder
      },
      { type: 'separator' },
      {
        label: 'Quit',
        click: quit
      }
    ]);
  }

  tray.setToolTip(`ScreenSense - ${getPaused() ? 'Paused' : 'Tracking'}`);
  tray.setContextMenu(buildMenu());

  return {
    tray,
    refresh() {
      tray.setToolTip(`ScreenSense - ${getPaused() ? 'Paused' : 'Tracking'}`);
      tray.setContextMenu(buildMenu());
    },
    destroy() {
      tray.destroy();
    }
  };
}

module.exports = {
  createTray
};
