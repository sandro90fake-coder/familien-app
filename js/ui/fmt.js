import { ALL, PEOPLE } from "../config.js";
import { addDays, fmtDay } from "../logic/dates.js";

const pad = (n) => String(n).padStart(2, "0");
export const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Date | ISO-String | {toDate()} | {seconds} → Date, sonst null. */
export function toDate(v) {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v.toDate === "function") return v.toDate();
  if (typeof v.seconds === "number") return new Date(v.seconds * 1000);
  const d = new Date(v);
  return isNaN(d) ? null : d;
}

const isMidnight = (d) => d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0 && d.getMilliseconds() === 0;
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** Letzter betroffener Kalendertag (Ende bei Mitternacht ist exklusiv). */
function lastDay(start, end) {
  if (!end || end < start) return start;
  return isMidnight(end) && !sameDay(end, start) ? addDays(end, -1) : end;
}

/** «Fr, 18. Dezember · 14:00 – 15:00» bzw. «… · Ganztägig». */
export function whenText(e) {
  const start = toDate(e.start);
  if (!start) return "";
  const end = toDate(e.end);
  const last = lastDay(start, end);
  const multi = !sameDay(start, last);
  if (e.allDay) return multi ? `${fmtDay(start)} – ${fmtDay(last)} · Ganztägig` : `${fmtDay(start)} · Ganztägig`;
  if (multi) return `${fmtDay(start)} ${hhmm(start)} – ${fmtDay(last)} ${end ? hhmm(end) : ""}`.trim();
  const range = end && end > start ? `${hhmm(start)} – ${hhmm(end)}` : hhmm(start);
  return `${fmtDay(start)} · ${range}`;
}

/** Personen eines Termins als Schlüsselliste ("ALL" aufgelöst, feste Reihenfolge). */
export function peopleOf(e) {
  const p = e.people || [];
  return p.includes("ALL") ? [...ALL] : ALL.filter((k) => p.includes(k));
}

export const namesOf = (keys) => keys.length === ALL.length ? "Alle" : keys.map((k) => PEOPLE[k].name).join(", ");

export const isUnassigned = (e) => !e.deleted && (e.people || []).length === 0;

/** Absender einer Einladung: Personenschlüssel (C/S/M/N) → Name, sonst der Text (z. B. E-Mail-Adresse). */
export const inviterName = (e) => (PEOPLE[e.invitedBy] && PEOPLE[e.invitedBy].name) || e.invitedBy || "";

/** Anzeigetitel eines Termins: leerer Titel → «Ohne Titel». */
export const titleOf = (e) => (e && String(e.title || "").trim()) || "Ohne Titel";
