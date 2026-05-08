'use strict';

/**
 * Map a Windows processName to a user-friendly app name.
 * - chrome.exe  -> Chrome
 * - Code.exe    -> VS Code
 * - spotify.exe -> Spotify
 * Fallbacks: derive a reasonable name from the executable (without .exe) if unknown.
 * @param {string} processName
 * @returns {string} app name
 */
function mapApp(processName) {
  if (typeof processName !== 'string') return 'Unknown';

  const lower = processName.toLowerCase();

  switch (lower) {
    case 'chrome.exe':
      return 'Chrome';
    case 'code.exe':
      return 'VS Code';
    case 'spotify.exe':
      return 'Spotify';
    default: {
      // Fallback: strip path and .exe, then capitalize
      const base = processName.split(/[\\/]/).pop();
      const clean = base.endsWith('.exe') ? base.slice(0, -4) : base;
      if (!clean) return 'Unknown';
      // Capitalize first letter for readability
      return clean.charAt(0).toUpperCase() + clean.slice(1);
    }
  }
}

/**
 * Extract activity from the window title by removing a suffix that represents the app.
 * Heuristic: if the title contains " - " and the suffix ends with the app name, take the part before " - ".
 * This handles titles like "YouTube - Google Chrome" -> "YouTube".
 * @param {string} windowTitle
 * @param {string} app a user-friendly app name (e.g., "Chrome", "VS Code", "Spotify")
 * @returns {string} activity (may be empty string)
 */
function extractActivity(windowTitle, app) {
  if (typeof windowTitle !== 'string') return '';

  const title = windowTitle.trim();
  if (!app) return title;

  const lower = title.toLowerCase();
  const appLower = app.toLowerCase();

  const sepIndex = lower.lastIndexOf(' - ');
  if (sepIndex !== -1) {
    const suffix = lower.substring(sepIndex + 3); // after " - "
    if (suffix.endsWith(appLower)) {
      // Activity is everything before the last " - "
      return title.substring(0, sepIndex).trim();
    }
  }

  // If no predictable suffix, return the full title as activity
  return title;
}

/**
 * Simple categorization based on app name.
 * - Chrome -> Neutral
 * - VS Code -> Productive
 * - Spotify -> Distracting
 * - Unknown/other -> Uncategorized
 * @param {string} app
 * @returns {string} category
 */
function categorize(app) {
  switch (app) {
    case 'Chrome':
      return 'Neutral';
    case 'VS Code':
      return 'Productive';
    case 'Spotify':
      return 'Distracting';
    default:
      return 'Uncategorized';
  }
}

/**
 * Public API
 * Parses the input data to a structured activity object.
 * Input: { processName, windowTitle }
 * Output: { app, activity, category }
 *
 * @param {{ processName?: string, windowTitle?: string }} data
 * @returns {{ app: string, activity: string, category: string }}
 */
function parseActivity(data) {
  const processName = (data && typeof data.processName === 'string') ? data.processName : '';
  const windowTitle = (data && typeof data.windowTitle === 'string') ? data.windowTitle : '';

  const app = mapApp(processName);
  const activity = extractActivity(windowTitle, app);
  const category = categorize(app);

  return { app, activity, category };
}

module.exports = { parseActivity };
