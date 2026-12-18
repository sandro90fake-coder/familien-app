import { test } from "node:test";
import assert from "node:assert/strict";
import { isTodoDueOn } from "../js/logic/recurrence.js";
import { dayKey, parseDay, weekdayIndex, addDays, startOfWeek, fmtDay } from "../js/logic/dates.js";
import { PEOPLE, KIDS, ALL, COLORS, CHEST_DEFAULTS, FIREBASE_CONFIG, FAMILY_INVITE_EMAIL } from "../js/config.js";

const D = (y, m, d) => new Date(y, m - 1, d);
const created = new Date(2026, 11, 10, 15, 30);

test("none mit due: ab createdAt-Tag an jedem Tag fällig (auch nach dem Bis-Datum), nicht davor", () => {
  const t = { repeat: { type: "none" }, due: "2026-12-20", createdAt: created };
  assert.equal(isTodoDueOn(t, D(2026, 12, 9)), false);
  assert.equal(isTodoDueOn(t, D(2026, 12, 10)), true);
  assert.equal(isTodoDueOn(t, D(2026, 12, 19)), true);
  assert.equal(isTodoDueOn(t, D(2026, 12, 20)), true);
  assert.equal(isTodoDueOn(t, D(2026, 12, 28)), true);   // überfällig, aber weiter fällig
  assert.equal(isTodoDueOn({ ...t, archived: true }, D(2026, 12, 19)), false);
});

test("none ohne due: ab createdAt-Tag, mit allen createdAt-Formen", () => {
  const forms = [
    created,
    created.toISOString(),
    { toDate: () => created },
    { seconds: Math.floor(created.getTime() / 1000) },
  ];
  for (const createdAt of forms) {
    const t = { repeat: { type: "none" }, createdAt };
    assert.equal(isTodoDueOn(t, D(2026, 12, 9)), false);
    assert.equal(isTodoDueOn(t, D(2026, 12, 10)), true);
    assert.equal(isTodoDueOn(t, D(2027, 3, 1)), true);
  }
});

test("daily: ab createdAt-Tag", () => {
  const t = { repeat: { type: "daily" }, createdAt: created };
  assert.equal(isTodoDueOn(t, D(2026, 12, 9)), false);
  assert.equal(isTodoDueOn(t, D(2026, 12, 10)), true);
  assert.equal(isTodoDueOn(t, D(2026, 12, 18)), true);
});

test("weekly Mo/Mi", () => {
  const t = { repeat: { type: "weekly", weekdays: [1, 3] }, createdAt: D(2026, 12, 1) };
  assert.equal(isTodoDueOn(t, D(2026, 12, 14)), true);
  assert.equal(isTodoDueOn(t, D(2026, 12, 16)), true);
  assert.equal(isTodoDueOn(t, D(2026, 12, 15)), false);
  assert.equal(isTodoDueOn(t, D(2026, 12, 20)), false); // Sonntag
});

test("monthly 25", () => {
  const t = { repeat: { type: "monthly", dayOfMonth: 25 }, createdAt: D(2026, 12, 1) };
  assert.equal(isTodoDueOn(t, D(2026, 12, 25)), true);
  assert.equal(isTodoDueOn(t, D(2026, 12, 24)), false);
});

test("monthly 31: letzter Tag kürzerer Monate", () => {
  const t = { repeat: { type: "monthly", dayOfMonth: 31 }, createdAt: D(2026, 12, 1) };
  assert.equal(isTodoDueOn(t, D(2027, 2, 28)), true);
  assert.equal(isTodoDueOn(t, D(2027, 2, 27)), false);
  assert.equal(isTodoDueOn(t, D(2027, 4, 30)), true);
  assert.equal(isTodoDueOn(t, D(2027, 3, 30)), false);
  assert.equal(isTodoDueOn(t, D(2027, 3, 31)), true);
  assert.equal(isTodoDueOn(t, D(2028, 2, 29)), true); // Schaltjahr
});

test("archived: immer false", () => {
  for (const repeat of [{ type: "none" }, { type: "daily" }]) {
    assert.equal(isTodoDueOn({ repeat, archived: true, createdAt: created }, D(2026, 12, 18)), false);
  }
});

test("Wiederholung vor createdAt nie fällig", () => {
  const t = { repeat: { type: "monthly", dayOfMonth: 5 }, createdAt: created };
  assert.equal(isTodoDueOn(t, D(2026, 12, 5)), false);
  assert.equal(isTodoDueOn(t, D(2027, 1, 5)), true);
});

test("fmtDay", () => {
  assert.equal(fmtDay(D(2026, 12, 18)), "Fr, 18. Dezember");
  assert.equal(fmtDay(D(2027, 3, 1)), "Mo, 1. März");
});

test("dates: dayKey/parseDay/weekdayIndex/addDays/startOfWeek", () => {
  assert.equal(dayKey(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
  const p = parseDay("2026-12-18");
  assert.equal(p.getFullYear(), 2026);
  assert.equal(p.getMonth(), 11);
  assert.equal(p.getHours(), 0);
  assert.equal(weekdayIndex(D(2026, 12, 14)), 1);
  assert.equal(weekdayIndex(D(2026, 12, 20)), 7);
  assert.equal(dayKey(addDays(D(2026, 12, 30), 3)), "2027-01-02");
  assert.equal(dayKey(startOfWeek(D(2026, 12, 20))), "2026-12-14");
  assert.equal(dayKey(startOfWeek(D(2026, 12, 14))), "2026-12-14");
});

test("config", () => {
  assert.deepEqual(ALL, ["C", "S", "M", "N"]);
  assert.deepEqual(KIDS, ["M", "N"]);
  assert.deepEqual(CHEST_DEFAULTS, { M: [3, 6, 12], N: [5, 10, 20] });
  assert.equal(PEOPLE.C.strong, "#FF6F91");
  assert.equal(PEOPLE.N.dark, "#9A5400");
  assert.equal(COLORS.primary, "#1F6FC5");
  assert.equal(FIREBASE_CONFIG.projectId, "familie-scarpatetti-app");
  assert.equal(FAMILY_INVITE_EMAIL, "familie.scarpatetti.app@gmail.com");
});
