'use strict';

const CATEGORY_CLASS = {
  productive: 'productive',
  neutral: 'neutral',
  distracting: 'distracting'
};

const state = {
  collapsed: false,
  paused: false,
  stats: null
};

const elements = {
  widget: document.getElementById('widget'),
  totalTime: document.getElementById('total-time'),
  currentDot: document.getElementById('current-dot'),
  currentApp: document.getElementById('current-app'),
  currentDuration: document.getElementById('current-duration'),
  topItems: document.getElementById('top-items'),
  productiveBar: document.getElementById('productive-bar'),
  neutralBar: document.getElementById('neutral-bar'),
  distractingBar: document.getElementById('distracting-bar'),
  productiveLabel: document.getElementById('productive-label'),
  distractingLabel: document.getElementById('distracting-label'),
  collapsedDot: document.getElementById('collapsed-dot'),
  collapsedApp: document.getElementById('collapsed-app'),
  collapsedDuration: document.getElementById('collapsed-duration'),
  collapsedExpand: document.getElementById('collapsed-expand'),
  collapseToggle: document.getElementById('collapse-toggle'),
  pauseToggle: document.getElementById('pause-toggle'),
  pauseIcon: document.getElementById('pause-icon')
};

function formatDuration(ms) {
  if (!ms || ms < 1000) return '0s';

  const totalSeconds = Math.floor(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;

  const totalMinutes = Math.floor(ms / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function percent(value, total) {
  if (!total) return 0;
  return Math.round((value / total) * 100);
}

function activityLabel(currentApp) {
  if (!currentApp) return 'Waiting for activity';
  return currentApp.domain || currentApp.appName || 'Unknown activity';
}

function setCategoryDot(element, category) {
  element.className = `category-dot ${CATEGORY_CLASS[category] || 'neutral'}`;
}

function renderTopItems(stats) {
  const items = stats.top3 || [];
  const maxDuration = Math.max(...items.map((item) => item.durationMs), 1);

  if (!items.length) {
    elements.topItems.innerHTML = '<p class="current-app">No tracked activity yet</p>';
    return;
  }

  elements.topItems.textContent = '';

  for (const item of items) {
    const row = document.createElement('div');
    row.className = 'top-item';

    const name = document.createElement('div');
    name.className = 'top-name';
    name.textContent = item.name;

    const time = document.createElement('div');
    time.className = 'top-time';
    time.textContent = formatDuration(item.durationMs);

    const track = document.createElement('div');
    track.className = 'top-track';

    const fill = document.createElement('span');
    fill.className = `top-fill ${CATEGORY_CLASS[item.category] || 'neutral'}`;
    fill.style.width = `${Math.max(4, Math.round((item.durationMs / maxDuration) * 100))}%`;

    track.appendChild(fill);
    row.append(name, time, track);
    elements.topItems.appendChild(row);
  }
}

function renderStats(stats) {
  state.stats = stats;

  const totalMs = stats.totalMs || 0;
  const current = activityLabel(stats.currentApp);
  const currentSessionMs = stats.currentApp ? stats.currentApp.sessionElapsedMs || 0 : 0;
  const currentCategory = stats.paused ? 'neutral' : stats.currentApp && stats.currentApp.category;
  const productivePercent = percent(stats.productiveMs || 0, totalMs);
  const neutralPercent = percent(stats.neutralMs || 0, totalMs);
  const distractingPercent = percent(stats.distractingMs || 0, totalMs);

  elements.totalTime.textContent = formatDuration(totalMs);
  elements.currentApp.textContent = stats.paused ? 'Paused' : current;
  elements.currentDuration.textContent = stats.paused
    ? 'Tracking paused'
    : `${formatDuration(currentSessionMs)} current session`;
  elements.collapsedApp.textContent = stats.paused ? 'Paused' : current;
  elements.collapsedDuration.textContent = stats.paused ? '' : formatDuration(currentSessionMs);

  setCategoryDot(elements.currentDot, currentCategory);
  setCategoryDot(elements.collapsedDot, currentCategory);

  elements.productiveBar.style.width = `${productivePercent}%`;
  elements.neutralBar.style.width = `${neutralPercent}%`;
  elements.distractingBar.style.width = `${distractingPercent}%`;
  elements.productiveLabel.textContent = `${productivePercent}% productive`;
  elements.distractingLabel.textContent = `${distractingPercent}% distracting`;

  state.paused = Boolean(stats.paused);
  elements.pauseIcon.textContent = state.paused ? '>' : 'II';
  elements.pauseToggle.title = state.paused ? 'Resume tracking' : 'Pause tracking';
  elements.pauseToggle.setAttribute('aria-label', elements.pauseToggle.title);

  renderTopItems(stats);
}

async function setCollapsed(collapsed) {
  state.collapsed = collapsed;
  elements.widget.classList.toggle('collapsed', collapsed);
  elements.widget.classList.toggle('expanded', !collapsed);
  elements.collapseToggle.title = collapsed ? 'Expand widget' : 'Collapse widget';
  elements.collapseToggle.setAttribute('aria-label', elements.collapseToggle.title);
  await window.screensense.setCollapsed(collapsed);
}

async function togglePaused() {
  state.paused = !state.paused;
  const result = await window.screensense.setPaused(state.paused);
  renderStats({
    ...(state.stats || {}),
    paused: result.paused
  });
}

async function init() {
  const initial = await window.screensense.getInitialState();
  state.collapsed = false;
  elements.widget.classList.toggle('collapsed', state.collapsed);
  elements.widget.classList.toggle('expanded', !state.collapsed);
  if (initial.settings && initial.settings.widget_collapsed) {
    await window.screensense.setCollapsed(false);
  }

  renderStats(initial.stats);
  window.screensense.onStatsUpdate(renderStats);

  elements.collapseToggle.addEventListener('click', (event) => {
    event.stopPropagation();
    setCollapsed(!state.collapsed);
  });
  elements.collapseToggle.addEventListener('dblclick', (event) => {
    event.stopPropagation();
  });
  elements.pauseToggle.addEventListener('click', (event) => {
    event.stopPropagation();
    togglePaused();
  });
  elements.pauseToggle.addEventListener('dblclick', (event) => {
    event.stopPropagation();
  });
  elements.collapsedExpand.addEventListener('click', (event) => {
    event.stopPropagation();
    setCollapsed(false);
  });
  elements.collapsedExpand.addEventListener('dblclick', (event) => {
    event.stopPropagation();
  });
  elements.widget.addEventListener('dblclick', () => setCollapsed(!state.collapsed));
}

init().catch((error) => {
  elements.currentApp.textContent = error && error.message ? error.message : 'Widget failed to start';
});
