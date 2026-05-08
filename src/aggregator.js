'use strict';

const { formatLocalDate } = require('./time');

const MAX_TICK_GAP_MS = 10000;

function createBucket(category) {
  return {
    durationMs: 0,
    category
  };
}

function activityNameFromSession(session) {
  return session.domain || session.appName;
}

function activityKey(parsed) {
  return [
    parsed.processName,
    parsed.windowTitle
  ].join('|');
}

function createAggregator() {
  const state = {
    date: formatLocalDate(),
    totalMs: 0,
    productiveMs: 0,
    neutralMs: 0,
    distractingMs: 0,
    byApp: new Map(),
    byDomain: new Map(),
    byActivity: new Map(),
    currentSession: null,
    lastTickAt: null
  };

  function addDuration(parsed, category, durationMs) {
    if (durationMs <= 0) return;

    state.totalMs += durationMs;
    if (category === 'productive') state.productiveMs += durationMs;
    if (category === 'neutral') state.neutralMs += durationMs;
    if (category === 'distracting') state.distractingMs += durationMs;

    const appBucket = state.byApp.get(parsed.appName) || createBucket(category);
    appBucket.durationMs += durationMs;
    appBucket.category = category;
    state.byApp.set(parsed.appName, appBucket);

    if (parsed.domain) {
      const domainBucket = state.byDomain.get(parsed.domain) || createBucket(category);
      domainBucket.durationMs += durationMs;
      domainBucket.category = category;
      state.byDomain.set(parsed.domain, domainBucket);
    }

    const activityName = parsed.domain || parsed.appName;
    const activityBucket = state.byActivity.get(activityName) || createBucket(category);
    activityBucket.durationMs += durationMs;
    activityBucket.category = category;
    state.byActivity.set(activityName, activityBucket);
  }

  function addSessionDuration(session, durationMs) {
    addDuration(
      {
        appName: session.appName,
        domain: session.domain
      },
      session.category,
      durationMs
    );
  }

  function closeCurrentSession(endTs, { countDuration = true } = {}) {
    if (!state.currentSession || endTs <= state.currentSession.startTs) return null;

    if (countDuration) {
      addSessionDuration(
        state.currentSession,
        Math.min(Math.max(0, endTs - (state.lastTickAt || state.currentSession.startTs)), MAX_TICK_GAP_MS)
      );
    }

    const closed = {
      ...state.currentSession,
      endTs
    };

    state.currentSession = null;
    return closed;
  }

  function openSession(parsed, category, startTs) {
    state.currentSession = {
      startTs,
      processName: parsed.processName,
      windowTitle: parsed.windowTitle,
      appName: parsed.appName,
      domain: parsed.domain,
      category,
      key: activityKey(parsed)
    };
  }

  function recordTick(parsed, category, timestamp = Date.now()) {
    const tickDate = formatLocalDate(new Date(timestamp));
    const closedSessions = [];

    if (tickDate !== state.date) {
      const closed = closeCurrentSession(timestamp);
      if (closed) closedSessions.push(closed);
      reset(tickDate);
    }

    if (!state.currentSession) {
      openSession(parsed, category, timestamp);
      state.lastTickAt = timestamp;
      return closedSessions;
    }

    const elapsedMs = Math.min(
      Math.max(0, timestamp - (state.lastTickAt || timestamp)),
      MAX_TICK_GAP_MS
    );

    const currentKey = activityKey(parsed);
    const changed = currentKey !== state.currentSession.key;

    if (changed) {
      addSessionDuration(state.currentSession, elapsedMs);
      const closed = closeCurrentSession(timestamp, { countDuration: false });
      if (closed) closedSessions.push(closed);
      openSession(parsed, category, timestamp);
    } else {
      addDuration(parsed, category, elapsedMs);
    }

    state.lastTickAt = timestamp;
    return closedSessions;
  }

  function reset(date = formatLocalDate()) {
    state.date = date;
    state.totalMs = 0;
    state.productiveMs = 0;
    state.neutralMs = 0;
    state.distractingMs = 0;
    state.byApp.clear();
    state.byDomain.clear();
    state.byActivity.clear();
    state.currentSession = null;
    state.lastTickAt = null;
  }

  function mapToSortedList(map) {
    return Array.from(map.entries())
      .map(([name, value]) => ({
        name,
        durationMs: value.durationMs,
        category: value.category
      }))
      .sort((a, b) => b.durationMs - a.durationMs);
  }

  function getSnapshot() {
    const currentActivityName = state.currentSession ? activityNameFromSession(state.currentSession) : null;
    const currentActivityBucket = currentActivityName ? state.byActivity.get(currentActivityName) : null;
    const currentActivityTotalMs = currentActivityBucket ? currentActivityBucket.durationMs : 0;
    const currentSessionElapsedMs = state.currentSession
      ? Math.max(0, (state.lastTickAt || Date.now()) - state.currentSession.startTs)
      : 0;

    return {
      date: state.date,
      totalMs: state.totalMs,
      productiveMs: state.productiveMs,
      neutralMs: state.neutralMs,
      distractingMs: state.distractingMs,
      currentApp: state.currentSession
        ? {
            appName: state.currentSession.appName,
            domain: state.currentSession.domain,
            category: state.currentSession.category,
            startedAt: state.currentSession.startTs,
            sessionElapsedMs: currentSessionElapsedMs,
            activityTotalMs: currentActivityTotalMs
          }
        : null,
      top3: mapToSortedList(state.byActivity).slice(0, 3)
    };
  }

  return {
    recordTick,
    closeCurrentSession,
    getSnapshot,
    reset
  };
}

module.exports = {
  createAggregator
};
