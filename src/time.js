'use strict';

function pad(value) {
  return String(value).padStart(2, '0');
}

function formatLocalDate(date = new Date()) {
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate())
  ].join('-');
}

module.exports = {
  formatLocalDate
};
