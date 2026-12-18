// Alle Funktionen rechnen mit lokalen Kalendertagen (App läuft in Europe/Zurich).
const WEEKDAYS = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli",
  "August", "September", "Oktober", "November", "Dezember"];

const pad = (n) => String(n).padStart(2, "0");

export function dayKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseDay(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Mo=1 … So=7 */
export function weekdayIndex(date) {
  return date.getDay() === 0 ? 7 : date.getDay();
}

export function addDays(date, n) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
}

/** Montag der Woche, lokale Mitternacht. */
export function startOfWeek(date) {
  return addDays(date, 1 - weekdayIndex(date));
}

export function fmtDay(date) {
  return `${WEEKDAYS[date.getDay()]}, ${date.getDate()}. ${MONTHS[date.getMonth()]}`;
}
