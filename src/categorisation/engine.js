'use strict';

const fs = require('fs');
const path = require('path');

const VALID_CATEGORIES = new Set(['productive', 'neutral', 'distracting']);

function readJsonFile(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function normalizeCategory(category) {
  if (typeof category !== 'string') return null;

  const normalized = category.toLowerCase();
  return VALID_CATEGORIES.has(normalized) ? normalized : null;
}

function normalizeRules(rules) {
  const normalized = {};

  for (const [key, value] of Object.entries(rules || {})) {
    const category = normalizeCategory(value);
    if (category) normalized[key.toLowerCase()] = category;
  }

  return normalized;
}

function ensureUserRulesFile(userRulesPath) {
  if (!userRulesPath || fs.existsSync(userRulesPath)) return;

  fs.mkdirSync(path.dirname(userRulesPath), { recursive: true });
  fs.writeFileSync(userRulesPath, '{}\n', 'utf8');
}

function createCategoriser({ defaultRulesPath, userRulesPath }) {
  const defaultRules = readJsonFile(defaultRulesPath, { domains: {}, processes: {} });
  let userRules = {};
  let userRulesWatcher = null;
  let reloadTimer = null;

  function reloadUserRules() {
    ensureUserRulesFile(userRulesPath);
    userRules = normalizeRules(readJsonFile(userRulesPath, {}));
  }

  function categorise(parsed) {
    const domain = parsed && parsed.domain ? parsed.domain.toLowerCase() : null;
    const process = parsed && parsed.processKey ? parsed.processKey.toLowerCase() : null;
    const appName = parsed && parsed.appName ? parsed.appName.toLowerCase() : null;

    if (domain && userRules[domain]) return userRules[domain];
    if (process && userRules[process]) return userRules[process];
    if (appName && userRules[appName]) return userRules[appName];

    if (domain && defaultRules.domains && defaultRules.domains[domain]) {
      return normalizeCategory(defaultRules.domains[domain]) || 'neutral';
    }

    if (process && defaultRules.processes && defaultRules.processes[process]) {
      return normalizeCategory(defaultRules.processes[process]) || 'neutral';
    }

    return 'neutral';
  }

  function stopWatchingUserRules() {
    if (reloadTimer) {
      clearTimeout(reloadTimer);
      reloadTimer = null;
    }

    if (userRulesWatcher) {
      userRulesWatcher.close();
      userRulesWatcher = null;
    }
  }

  function watchUserRules({ debounceMs = 250, onReload, onError } = {}) {
    stopWatchingUserRules();
    ensureUserRulesFile(userRulesPath);

    try {
      const userRulesDir = path.dirname(userRulesPath);
      const userRulesFile = path.basename(userRulesPath).toLowerCase();

      userRulesWatcher = fs.watch(userRulesDir, (_eventType, filename) => {
        if (filename && String(filename).toLowerCase() !== userRulesFile) return;

        if (reloadTimer) clearTimeout(reloadTimer);
        reloadTimer = setTimeout(() => {
          reloadTimer = null;

          try {
            reloadUserRules();
            if (typeof onReload === 'function') onReload();
          } catch (error) {
            if (typeof onError === 'function') onError(error);
          }
        }, debounceMs);
      });
    } catch (error) {
      if (typeof onError === 'function') onError(error);
    }

    return {
      stop: stopWatchingUserRules
    };
  }

  reloadUserRules();

  return {
    categorise,
    reloadUserRules,
    watchUserRules,
    stopWatchingUserRules
  };
}

module.exports = {
  createCategoriser
};
