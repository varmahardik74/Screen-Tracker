'use strict';

const { formatLocalDate } = require('../time');

function startRolloverWatch({ writer, aggregator, intervalMs = 30000 }) {
  let currentDate = formatLocalDate();

  const timer = setInterval(() => {
    const nextDate = formatLocalDate();
    if (nextDate === currentDate) return;

    currentDate = nextDate;
    writer.closeDay(nextDate);
    aggregator.reset(nextDate);
  }, intervalMs);

  return {
    stop() {
      clearInterval(timer);
    }
  };
}

module.exports = {
  startRolloverWatch
};
