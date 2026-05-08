'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { formatLocalDate } = require('../time');

const SCHEMA_VERSION = '1.0';

function createEmptyDay(date) {
  return {
    date,
    schema_version: SCHEMA_VERSION,
    sessions: []
  };
}

function readDayFile(filePath, date) {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (parsed && Array.isArray(parsed.sessions)) return parsed;
  } catch {
    // A missing or malformed file should not stop tracking.
  }

  return createEmptyDay(date);
}

function createSession(input) {
  const startTs = input.startTs;
  const endTs = input.endTs;

  return {
    id: crypto.randomUUID(),
    start_ts: startTs,
    end_ts: endTs,
    duration_ms: Math.max(0, endTs - startTs),
    process_name: input.processName,
    window_title: input.windowTitle,
    app_name: input.appName,
    domain: input.domain || null,
    category: input.category,
    idle_excluded_ms: 0
  };
}

function createWriter({ dataDir }) {
  fs.mkdirSync(dataDir, { recursive: true });

  let currentDate = formatLocalDate();
  let filePath = path.join(dataDir, `${currentDate}.json`);
  let dayBuffer = readDayFile(filePath, currentDate);
  let flushTimer = null;

  function switchToDate(date) {
    currentDate = date;
    filePath = path.join(dataDir, `${currentDate}.json`);
    dayBuffer = readDayFile(filePath, currentDate);
  }

  function appendSession(sessionInput) {
    if (!sessionInput || sessionInput.endTs <= sessionInput.startTs) return null;

    const sessionDate = formatLocalDate(new Date(sessionInput.startTs));
    if (sessionDate !== currentDate) switchToDate(sessionDate);

    const session = createSession(sessionInput);
    dayBuffer.sessions.push(session);
    return session;
  }

  function flush() {
    fs.mkdirSync(dataDir, { recursive: true });

    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, `${JSON.stringify(dayBuffer, null, 2)}\n`, 'utf8');
    fs.renameSync(tmpPath, filePath);
  }

  function scheduleFlush(intervalMs) {
    if (flushTimer) clearInterval(flushTimer);

    flushTimer = setInterval(() => {
      try {
        flush();
      } catch (error) {
        console.error(JSON.stringify({
          type: 'storage-error',
          timestamp: Date.now(),
          error: error && error.message ? error.message : 'unknown'
        }));
      }
    }, intervalMs);

    return flushTimer;
  }

  function closeDay(nextDate = formatLocalDate()) {
    flush();
    switchToDate(nextDate);
    flush();
  }

  function stopFlushSchedule() {
    if (flushTimer) {
      clearInterval(flushTimer);
      flushTimer = null;
    }
  }

  function getCurrentDate() {
    return currentDate;
  }

  return {
    appendSession,
    flush,
    scheduleFlush,
    closeDay,
    stopFlushSchedule,
    getCurrentDate
  };
}

module.exports = {
  createWriter
};
