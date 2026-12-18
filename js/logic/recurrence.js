import { dayKey, weekdayIndex } from "./dates.js";

/** Date | ISO-String | {toDate()} | {seconds} → Date, sonst null. */
function toDate(v) {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v.toDate === "function") return v.toDate();
  if (typeof v.seconds === "number") return new Date(v.seconds * 1000);
  const d = new Date(v);
  return isNaN(d) ? null : d;
}

function daysInMonth(date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
}

export function isTodoDueOn(todo, date) {
  if (todo.archived) return false;
  const key = dayKey(date);
  const created = toDate(todo.createdAt);
  const createdKey = created ? dayKey(created) : null;
  const repeat = todo.repeat || { type: "none" };

  // Einmalig (mit oder ohne «Bis»): ab createdAt an jedem Tag fällig, bis es erledigt (= archiviert) ist.
  // Nach dem «Bis»-Datum ist es überfällig (Flag `overdue` in today.js).
  if (repeat.type === "none") return createdKey ? key >= createdKey : true;

  if (createdKey && key < createdKey) return false;

  switch (repeat.type) {
    case "daily":
      return true;
    case "weekly":
      return (repeat.weekdays || []).includes(weekdayIndex(date));
    case "monthly": {
      const target = Math.min(repeat.dayOfMonth, daysInMonth(date));
      return date.getDate() === target;
    }
    default:
      return false;
  }
}
