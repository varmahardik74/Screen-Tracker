'use strict';

const { execFile } = require('child_process');
const path = require('path');

const DEFAULT_INTERVAL_MS = 3000;
const DEFAULT_TIMEOUT_MS = 5000;
const SCRIPT_PATH = path.join(__dirname, '..', '..', 'get-active-window.ps1');

function normalizeWindowPayload(raw) {
  return {
    processName: typeof raw.processName === 'string' ? raw.processName : 'unknown.exe',
    windowTitle: typeof raw.windowTitle === 'string' ? raw.windowTitle : '',
    timestamp: Date.now()
  };
}

function fetchActiveWindow({ timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return new Promise((resolve) => {
    execFile(
      'powershell',
      ['-ExecutionPolicy', 'Bypass', '-File', SCRIPT_PATH],
      { windowsHide: true, timeout: timeoutMs },
      (error, stdout, stderr) => {
        if (error) {
          resolve({
            error: error.message,
            code: error.code,
            stderr: stderr ? stderr.toString() : null
          });
          return;
        }

        const output = (stdout || '').toString().trim();
        if (!output) {
          resolve(null);
          return;
        }

        try {
          resolve(normalizeWindowPayload(JSON.parse(output)));
        } catch {
          resolve({ error: 'invalid-json', raw: output });
        }
      }
    );
  });
}

function startPolling({ intervalMs = DEFAULT_INTERVAL_MS, onWindow, onError } = {}) {
  if (typeof onWindow !== 'function') {
    throw new TypeError('startPolling requires an onWindow callback');
  }

  let stopped = false;
  let polling = false;
  let timeoutId = null;

  async function tick() {
    if (stopped || polling) return;

    polling = true;

    try {
      const result = await fetchActiveWindow();

      if (result && result.error) {
        if (typeof onError === 'function') onError(result);
      } else if (result) {
        onWindow(result);
      }
    } catch (error) {
      if (typeof onError === 'function') {
        onError({ error: error && error.message ? error.message : 'unknown' });
      }
    } finally {
      polling = false;

      if (!stopped) {
        timeoutId = setTimeout(tick, intervalMs);
      }
    }
  }

  tick();

  return {
    stop() {
      stopped = true;
      if (timeoutId) clearTimeout(timeoutId);
    }
  };
}

module.exports = {
  fetchActiveWindow,
  startPolling
};
