import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDay, buildWeek } from "../js/logic/today.js";

const d = (y, m, dd) => new Date(y, m - 1, dd);
const schedules = [{
  id: "s1", kid: "N", from: "2026-08-01", to: "2027-01-31",
  blocks: { fr: [{ start: "08:15", end: "12:00", label: "Kindergarten" }] },
}];
const ev = (o) => ({ deleted: false, allDay: false, source: "manual", ...o });
const todo = (o) => ({ repeat: { type: "none" }, stars: 0, icon: "", archived: false, createdAt: d(2026, 12, 1), ...o });

test("Nino am 18.12.: Plan, Termin, To-dos in Reihenfolge", () => {
  const data = {
    schedules,
    events: [ev({ id: "e1", title: "Zahnarzt", start: new Date(2026, 11, 18, 14, 0), end: new Date(2026, 11, 18, 15, 0), people: ["N"] })],
    todos: [todo({ id: "t1", title: "Zähne putzen", people: ["N"], stars: 1 })],
    done: [],
  };
  const col = buildDay(d(2026, 12, 18), data).N;
  assert.deepEqual(col.map((i) => [i.kind, i.title, i.time]), [
    ["plan", "Kindergarten", "08:15–12:00"],
    ["event", "Zahnarzt", "14:00"],
    ["todo", "Zähne putzen", undefined],
  ]);
  assert.equal(col[2].done, false);
  assert.equal(buildDay(d(2026, 12, 18), data).M.length, 0);
});

test("Termin 23:00–01:00 erscheint am 18. und 19.", () => {
  const data = { schedules: [], todos: [], done: [], events: [ev({ id: "e", title: "Silvester", start: new Date(2026, 11, 18, 23), end: new Date(2026, 11, 19, 1), people: ["C"] })] };
  assert.equal(buildDay(d(2026, 12, 18), data).C[0].time, "23:00");
  assert.equal(buildDay(d(2026, 12, 19), data).C[0].time, "bis 01:00");
  assert.equal(buildDay(d(2026, 12, 20), data).C.length, 0);
});

test("ganztägiger Termin 18.–20. erscheint an 3 Tagen; Firestore-Timestamps", () => {
  const ts = (x) => ({ toDate: () => x });
  const data = { schedules: [], todos: [], done: [], events: [ev({ id: "e", title: "Ferien", allDay: true, start: ts(d(2026, 12, 18)), end: ts(d(2026, 12, 21)), people: ["S"] })] };
  const hits = [17, 18, 19, 20, 21].map((n) => buildDay(d(2026, 12, n), data).S.length);
  assert.deepEqual(hits, [0, 1, 1, 1, 0]);
  assert.equal(buildDay(d(2026, 12, 18), data).S[0].allDay, true);
});

test("ganztägig mit Ende am 20. um 23:59 (manuell) zählt den 20. mit", () => {
  const data = { schedules: [], todos: [], done: [], events: [ev({ id: "e", title: "X", allDay: true, start: d(2026, 12, 18), end: new Date(2026, 11, 20, 23, 59), people: ["S"] })] };
  assert.deepEqual([17, 18, 19, 20, 21].map((n) => buildDay(d(2026, 12, n), data).S.length), [0, 1, 1, 1, 0]);
});

test("ganztägig mit Ende = Mitternacht des Folgetags ist exklusiv", () => {
  const data = { schedules: [], todos: [], done: [], events: [ev({ id: "e", title: "X", allDay: true, start: "2026-12-18T00:00:00", end: "2026-12-19T00:00:00", people: ["S"] })] };
  assert.deepEqual([18, 19].map((n) => buildDay(d(2026, 12, n), data).S.length), [1, 0]);
});

test("deleted und people:[] werden nicht angezeigt", () => {
  const base = { title: "x", start: new Date(2026, 11, 18, 10), end: new Date(2026, 11, 18, 11) };
  const data = { schedules: [], todos: [], done: [], events: [ev({ ...base, id: "a", people: ["C"], deleted: true }), ev({ ...base, id: "b", people: [] })] };
  const day = buildDay(d(2026, 12, 18), data);
  assert.equal(Object.values(day).flat().length, 0);
});

test("einmaliges To-do ohne due: erledigt am 17. → am 18. weg; erledigt heute → done:true", () => {
  const todos = [todo({ id: "t", title: "Einmal", people: ["M"] })];
  const done = [{ todoId: "t", date: "2026-12-17", person: "M" }];
  assert.equal(buildDay(d(2026, 12, 18), { schedules: [], events: [], todos, done }).M.length, 0);
  assert.equal(buildDay(d(2026, 12, 17), { schedules: [], events: [], todos, done }).M[0].done, true);
  assert.equal(buildDay(d(2026, 12, 16), { schedules: [], events: [], todos, done }).M[0].done, false);
});

test("offene To-dos vor erledigten, am Ende", () => {
  const todos = [todo({ id: "a", title: "A", people: ["M"] }), todo({ id: "b", title: "B", people: ["M"] })];
  const done = [{ todoId: "a", date: "2026-12-18", person: "M" }];
  const col = buildDay(d(2026, 12, 18), { schedules: [], events: [], todos, done }).M;
  assert.deepEqual(col.map((i) => i.title), ["B", "A"]);
});

test("Grosi mit 4 Personen → rows.ALL[6]; Plan in Kinderzeile", () => {
  const data = { schedules, todos: [], done: [], events: [ev({ id: "g", title: "Grosi", start: new Date(2026, 11, 20, 12), end: new Date(2026, 11, 20, 14), people: ["C", "S", "M", "N"] })] };
  const w = buildWeek(d(2026, 12, 14), data);
  assert.equal(w.days.length, 7);
  assert.equal(w.rows.ALL[6][0].title, "Grosi");
  assert.equal(w.rows.C[6].length, 0);
  assert.equal(w.rows.N[4][0].title, "Kindergarten");
  assert.equal(buildDay(d(2026, 12, 20), data).M[0].title, "Grosi");
});

test("To-do für [\"ALL\"]: in jeder Spalte, ein Eintrag erledigt es für alle", () => {
  const todos = [todo({ id: "t", title: "Tisch decken", people: ["ALL"] })];
  const done = [{ todoId: "t", date: "2026-12-18", person: "C" }];
  const day = buildDay(d(2026, 12, 18), { schedules: [], events: [], todos, done });
  for (const p of ["C", "S", "M", "N"]) assert.equal(day[p][0].done, true);
  const w = buildWeek(d(2026, 12, 14), { schedules: [], events: [], todos, done });
  assert.equal(w.rows.ALL[4][0].title, "Tisch decken");
  assert.equal(w.rows.C[4].length, 0);
});

test("To-do mit «Bis»: ab Anlage täglich sichtbar, nach dem Datum überfällig, erledigt → weg", () => {
  const todos = [todo({ id: "t", title: "Rechnung", people: ["C"], due: "2026-12-18", createdAt: d(2026, 12, 10) })];
  const data = { schedules: [], events: [], todos, done: [] };
  assert.equal(buildDay(d(2026, 12, 9), data).C.length, 0);
  const before = buildDay(d(2026, 12, 12), data).C[0];
  assert.equal(before.title, "Rechnung"); assert.ok(!before.overdue);
  assert.ok(!buildDay(d(2026, 12, 18), data).C[0].overdue);                 // am Fälligkeitstag nicht überfällig
  assert.equal(buildDay(d(2026, 12, 19), data).C[0].overdue, true);
  assert.equal(buildDay(d(2026, 12, 30), data).C[0].overdue, true);
  // erledigt am 20.: archiviert + completedDate → am 20. abgehakt sichtbar (nicht überfällig), danach weg
  const archived = [{ ...todos[0], archived: true, completedDate: "2026-12-20" }];
  const done = [{ todoId: "t", date: "2026-12-20", person: "C" }];
  const day20 = buildDay(d(2026, 12, 20), { schedules: [], events: [], todos: archived, done }).C[0];
  assert.equal(day20.done, true); assert.ok(!day20.overdue);
  assert.equal(buildDay(d(2026, 12, 21), { schedules: [], events: [], todos: archived, done }).C.length, 0);
});

test("archiviertes (gelöschtes) einmaliges To-do ohne completedDate bleibt unsichtbar; Wiederholungen nie überfällig", () => {
  const gone = [todo({ id: "t", title: "x", people: ["C"], archived: true })];
  assert.equal(buildDay(d(2026, 12, 18), { schedules: [], events: [], todos: gone, done: [] }).C.length, 0);
  const rep = [todo({ id: "r", title: "y", people: ["C"], repeat: { type: "daily" }, due: "2026-12-01" })];
  assert.ok(!buildDay(d(2026, 12, 18), { schedules: [], events: [], todos: rep, done: [] }).C[0].overdue);
});

test("einmaliges To-do bleibt auch mit begrenzten Erledigt-Einträgen korrekt (archiviert statt Verlauf)", () => {
  // Erledigt vor 40 Tagen, Eintrag nicht mehr geladen; archived:true hält es weg
  const todos = [todo({ id: "t", title: "Alt", people: ["M"], archived: true, completedDate: "2026-11-08" })];
  assert.equal(buildDay(d(2026, 12, 18), { schedules: [], events: [], todos, done: [] }).M.length, 0);
});
