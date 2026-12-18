import { dayKey, weekdayIndex } from "./dates.js";

const DAY_KEYS = ["mo", "di", "mi", "do", "fr"];

/** Plan des Kindes, der am Datum gilt; bei Überlappung gewinnt das spätere `from`. */
export function activePlan(schedules, kid, date) {
  const key = dayKey(date);
  let best = null;
  for (const s of schedules) {
    if (s.kid !== kid || s.from > key || s.to < key) continue;
    if (!best || s.from > best.from) best = s;
  }
  return best;
}

export function blocksForDate(schedules, kid, date) {
  const idx = weekdayIndex(date);
  if (idx > 5) return [];
  const plan = activePlan(schedules, kid, date);
  if (!plan) return [];
  const blocks = (plan.blocks && plan.blocks[DAY_KEYS[idx - 1]]) || [];
  return [...blocks].sort((a, b) => a.start.localeCompare(b.start));
}

export function planStatus(plan, today) {
  const key = dayKey(today);
  if (plan.from > key) return "entwurf";
  if (plan.to < key) return "abgelaufen";
  return "aktiv";
}

/** Kopie ohne id; Blöcke tief kopiert. */
export function copyPlan(plan, { name, from, to }) {
  const blocks = {};
  for (const k of DAY_KEYS) blocks[k] = (plan.blocks?.[k] || []).map((b) => ({ ...b }));
  return { kid: plan.kid, name, from, to, blocks };
}
