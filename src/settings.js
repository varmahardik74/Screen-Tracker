'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_SETTINGS = {
  idle_threshold_seconds: 60,
  data_retention_days: 30,
  widget_position: null,
  widget_collapsed: false,
  autostart_enabled: true,
  poll_interval_ms: 1000,
  flush_interval_ms: 30000
};

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function createSettingsStore({ userDataDir }) {
  const settingsPath = path.join(userDataDir, 'settings.json');
  let settings = { ...DEFAULT_SETTINGS };

  function load() {
    fs.mkdirSync(userDataDir, { recursive: true });
    settings = {
      ...DEFAULT_SETTINGS,
      ...readJson(settingsPath, {})
    };
    save();
    return get();
  }

  function save() {
    fs.mkdirSync(userDataDir, { recursive: true });
    fs.writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, 'utf8');
  }

  function get() {
    return JSON.parse(JSON.stringify(settings));
  }

  function update(patch) {
    settings = {
      ...settings,
      ...patch
    };
    save();
    return get();
  }

  load();

  return {
    get,
    update,
    settingsPath
  };
}

module.exports = {
  DEFAULT_SETTINGS,
  createSettingsStore
};
