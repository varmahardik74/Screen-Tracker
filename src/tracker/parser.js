'use strict';

const BROWSER_SUFFIXES = {
  'chrome.exe': [' - Google Chrome', ' - Chrome'],
  'msedge.exe': [' - Microsoft Edge'],
  'firefox.exe': [' - Mozilla Firefox', ' - Firefox'],
  'brave.exe': [' - Brave']
};

const PROCESS_NAME_MAP = {
  'chrome.exe': 'Google Chrome',
  'msedge.exe': 'Microsoft Edge',
  'firefox.exe': 'Firefox',
  'brave.exe': 'Brave',
  'code.exe': 'VS Code',
  'cursor.exe': 'Cursor',
  'windsurf.exe': 'Windsurf',
  'slack.exe': 'Slack',
  'teams.exe': 'Microsoft Teams',
  'discord.exe': 'Discord',
  'spotify.exe': 'Spotify',
  'explorer.exe': 'Windows Explorer',
  'powershell.exe': 'PowerShell',
  'cmd.exe': 'Command Prompt',
  'windowsterminal.exe': 'Windows Terminal',
  'postman.exe': 'Postman',
  'notion.exe': 'Notion',
  'obsidian.exe': 'Obsidian',
  'idle.exe': 'Idle'
};

const DOMAIN_KEYWORDS = [
  ['youtube', 'youtube.com'],
  ['github', 'github.com'],
  ['gitlab', 'gitlab.com'],
  ['bitbucket', 'bitbucket.org'],
  ['stackoverflow', 'stackoverflow.com'],
  ['stack overflow', 'stackoverflow.com'],
  ['developer.mozilla', 'developer.mozilla.org'],
  ['mdn web docs', 'developer.mozilla.org'],
  ['microsoft learn', 'learn.microsoft.com'],
  ['notion', 'notion.so'],
  ['confluence', 'confluence'],
  ['jira', 'jira'],
  ['figma', 'figma.com'],
  ['miro', 'miro.com'],
  ['chatgpt', 'chatgpt.com'],
  ['claude', 'claude.ai'],
  ['perplexity', 'perplexity.ai'],
  ['100x.dev', '100x.dev'],
  ['100xdevs', '100x.dev'],
  ['100x', '100x.dev'],
  ['freecodecamp', 'freecodecamp.org'],
  ['frontend masters', 'frontendmasters.com'],
  ['frontendmasters', 'frontendmasters.com'],
  ['udemy', 'udemy.com'],
  ['coursera', 'coursera.org'],
  ['linear', 'linear.app'],
  ['asana', 'asana.com'],
  ['twitch', 'twitch.tv'],
  ['netflix', 'netflix.com'],
  ['disney+', 'disneyplus.com'],
  ['prime video', 'primevideo.com'],
  ['twitter', 'twitter.com'],
  [' x ', 'x.com'],
  ['instagram', 'instagram.com'],
  ['tiktok', 'tiktok.com'],
  ['facebook', 'facebook.com'],
  ['reddit', 'reddit.com'],
  ['9gag', '9gag.com'],
  ['buzzfeed', 'buzzfeed.com']
];

function processKey(processName) {
  const name = typeof processName === 'string' ? processName : '';
  return name.split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, '');
}

function normalizeProcessName(processName) {
  const key = processKey(processName);
  return key ? `${key}.exe` : 'unknown.exe';
}

function toTitleCase(value) {
  if (!value) return 'Unknown';
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function appNameFromProcess(processName) {
  const normalized = normalizeProcessName(processName);
  return PROCESS_NAME_MAP[normalized] || toTitleCase(processKey(normalized));
}

function sanitizeTitle(title) {
  if (typeof title !== 'string') return '';

  return title
    .replace(/[A-Z]:\\[^\s|]+/gi, '[path]')
    .replace(/\b[\w.%+-]+@[\w.-]+\.[A-Za-z]{2,}\b/g, '[email]')
    .trim();
}

function stripBrowserSuffix(processName, title) {
  const suffixes = BROWSER_SUFFIXES[normalizeProcessName(processName)] || [];
  let cleaned = title;

  for (const suffix of suffixes) {
    if (cleaned.toLowerCase().endsWith(suffix.toLowerCase())) {
      cleaned = cleaned.slice(0, -suffix.length).trim();
      break;
    }
  }

  return cleaned;
}

function extractDomain(processName, title) {
  if (!BROWSER_SUFFIXES[normalizeProcessName(processName)]) return null;

  const searchable = ` ${title.toLowerCase()} `;
  const match = DOMAIN_KEYWORDS.find(([keyword]) => searchable.includes(keyword));
  return match ? match[1] : null;
}

function truncateTitle(title, maxLength = 80) {
  if (title.length <= maxLength) return title;
  return `${title.slice(0, maxLength - 1)}...`;
}

function parse(raw) {
  const processName = normalizeProcessName(raw && raw.processName);
  const windowTitle = sanitizeTitle(raw && raw.windowTitle);
  const browserTitle = stripBrowserSuffix(processName, windowTitle);
  const domain = extractDomain(processName, browserTitle);
  const displayTitle = truncateTitle(browserTitle || windowTitle);

  return {
    processName,
    processKey: processKey(processName),
    windowTitle,
    appName: appNameFromProcess(processName),
    domain,
    displayTitle
  };
}

module.exports = {
  parse,
  processKey
};
