import { ALL, KIDS } from "../config.js";
import { addDays, dayKey, startOfWeek } from "./dates.js";
import { isTodoDueOn } from "./recurrence.js";
import { blocksForDate } from "./schedule.js";

const pad = (n) => String(n).padStart(2, "0");
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Date | ISO-String | {toDate()} | {seconds} → Date, sonst null. */
function toDate(v) {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v.toDate === "function") return v.toDate();
  if (typeof v.seconds === "number") return new Date(v.seconds * 1000);
  const d = new Date(v);
  return isNaN(d) ? null : d;
}

const midnight = (d) => d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0 && d.getMilliseconds() === 0;
const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

function eventPeople(e) {
  const p = e.people || [];
  return p.includes("ALL") ? ALL : p;
}
const isEveryone = (people) => ALL.every((p) => people.includes(p));

/** Event → Item für `date`, oder null wenn er den Tag nicht berührt. */
function eventItem(e, date) {
  if (e.deleted) return null;
  const people = eventPeople(e);
  if (people.length === 0) return null;
  const start = toDate(e.start);
  if (!start) return null;
  let end = toDate(e.end) || start;
  if (end < start) end = start;
  const key = dayKey(date);
  const startKey = dayKey(start);
  const base = { kind: "event", id: e.id, title: e.title && String(e.title).trim() ? e.title : "Ohne Titel", invite: e.source === "invite", people };

  if (e.allDay) {
    // Ende exklusiv, wenn es Mitternacht eines späteren Tags ist (Kalender-Konvention).
    let lastKey = dayKey(end);
    if (midnight(end) && lastKey > startKey) lastKey = dayKey(addDays(dayStart(end), -1));
    if (key < startKey || key > lastKey) return null;
    return { ...base, allDay: true, sort: "00:00" };
  }

  let lastKey = dayKey(end);
  if (midnight(end) && lastKey > startKey) lastKey = dayKey(addDays(dayStart(end), -1));
  if (key < startKey || key > lastKey) return null;
  if (key === startKey) return { ...base, allDay: false, time: hhmm(start), sort: hhmm(start) };
  return { ...base, allDay: false, time: `bis ${hhmm(end)}`, sort: "00:00" };
}

function isDoneFor(todo, person, done, pred) {
  const all = (todo.people || []).includes("ALL");
  return done.some((r) => r.todoId === todo.id && (all || r.person === person) && pred(r.date));
}

function todoItem(t, person, date, done) {
  const key = dayKey(date);
  const repeat = t.repeat || { type: "none" };
  const once = repeat.type === "none";
  // Einmaliges To-do wird beim Erledigen archiviert: am Tag der Erledigung bleibt es (abgehakt) sichtbar.
  const keptDone = once && !!t.archived && t.completedDate === key;
  if (!keptDone && !isTodoDueOn(t, date)) return null;
  // Einmaliges To-do bleibt offen, bis es erledigt ist (auch bei mehreren Personen pro Person).
  if (once && isDoneFor(t, person, done, (d) => d < key)) return null;
  const isDone = isDoneFor(t, person, done, (d) => d === key);
  const item = {
    kind: "todo", id: t.id, title: t.title,
    done: isDone,
    stars: t.stars, repeat: !once, icon: t.icon,
    people: t.people,
  };
  if (once && t.due && key > t.due && !isDone) item.overdue = true;
  return item;
}

function rank(i) {
  if (i.kind === "todo") return [2, i.done ? 1 : 0, ""];
  if (i.allDay) return [0, 0, ""];
  return [1, 0, i.sort];
}
function compare(a, b) {
  const ra = rank(a), rb = rank(b);
  for (let k = 0; k < 3; k++) if (ra[k] !== rb[k]) return ra[k] < rb[k] ? -1 : 1;
  return 0;
}
function finish(items) {
  return items.sort(compare).map(({ sort, ...rest }) => rest);
}

function planItems(schedules, person, date) {
  if (!KIDS.includes(person)) return [];
  return blocksForDate(schedules || [], person, date).map((b) => ({
    kind: "plan", title: b.label, time: `${b.start}–${b.end}`, sort: b.start,
  }));
}

function dayItems(date, person, { events = [], schedules = [], todos = [], done = [] }, filter) {
  const items = planItems(schedules, person, date);
  for (const e of events) {
    const it = eventItem(e, date);
    if (it && it.people.includes(person) && filter.event(it)) items.push(it);
  }
  for (const t of todos) {
    const ppl = t.people || [];
    if (!(ppl.includes("ALL") || ppl.includes(person)) || !filter.todo(t)) continue;
    const it = todoItem(t, person, date, done);
    if (it) items.push(it);
  }
  return finish(items);
}

const anyFilter = { event: () => true, todo: () => true };

export function buildDay(date, data) {
  const out = {};
  for (const p of ALL) out[p] = dayItems(date, p, data, anyFilter);
  return out;
}

export function buildWeek(monday, data) {
  const start = startOfWeek(monday);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const rows = { ALL: [], C: [], S: [], M: [], N: [] };
  const personFilter = {
    event: (it) => !isEveryone(it.people),
    todo: (t) => !(t.people || []).includes("ALL"),
  };
  for (const date of days) {
    // Zeile ALL: Termine aller vier Personen und To-dos für ["ALL"] (einmal, nicht pro Person).
    const shared = [];
    for (const e of data.events || []) {
      const it = eventItem(e, date);
      if (it && isEveryone(it.people)) shared.push(it);
    }
    for (const t of data.todos || []) {
      if (!(t.people || []).includes("ALL")) continue;
      const it = todoItem(t, "C", date, data.done || []);
      if (it) shared.push(it);
    }
    rows.ALL.push(finish(shared));
    for (const p of ALL) rows[p].push(dayItems(date, p, data, personFilter));
  }
  return { days, rows };
}
