import { store } from "../../store.js";
import { KIDS, PEOPLE } from "../../config.js";
import { registerView } from "../shell.js";
import { h, icon, avatar } from "../dom.js";
import { addDays, dayKey, parseDay } from "../../logic/dates.js";
import { activePlan, copyPlan, planStatus } from "../../logic/schedule.js";

const DAYS = [["mo", "Montag"], ["di", "Dienstag"], ["mi", "Mittwoch"], ["do", "Donnerstag"], ["fr", "Freitag"]];
const STATUS = { aktiv: "Aktiv", entwurf: "Entwurf · startet automatisch", abgelaufen: "Abgelaufen" };
const ORDER_ERR = "Ende muss nach dem Start liegen";

let kid = null;
let selId = null;
let creating = false;
let openDay = null;   // Tag mit offenem «+ Block»-Formular

function addMonths(key, n) {
  const d = parseDay(key);
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return dayKey(new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last)));
}

const clone = (plan) => ({ ...plan, blocks: copyPlan(plan, plan).blocks });
const save = (plan) => store.saveSchedule(plan);

function blockForm(plan, dk, redraw) {
  const start = h("input", { type: "time", "data-b": "start", value: "08:00", "aria-label": "Start" });
  const end = h("input", { type: "time", "data-b": "end", value: "09:00", "aria-label": "Ende" });
  const label = h("input", { type: "text", "data-b": "label", placeholder: "Bezeichnung", "aria-label": "Bezeichnung", autocomplete: "off" });
  const err = h("p", { class: "error", role: "alert" });
  const submit = () => {
    const text = label.value.trim();
    if (!start.value || !end.value || end.value <= start.value) { err.textContent = ORDER_ERR; return; }
    if (!text) { err.textContent = "Bitte Bezeichnung eingeben"; return; }
    const next = clone(plan);
    next.blocks[dk] = [...next.blocks[dk], { start: start.value, end: end.value, label: text }];
    openDay = null;
    save(next);
    redraw();
  };
  return h("div", { class: "pl-form", "data-block-form": true },
    h("div", { class: "pl-row" }, h("label", {}, "Start", start), h("label", {}, "Ende", end)),
    h("label", {}, "Bezeichnung", label), err,
    h("div", { class: "pl-row" },
      h("button", { type: "button", class: "pop-later", onclick: () => { openDay = null; redraw(); } }, "Abbrechen"),
      h("button", { type: "button", class: "btn", "data-block-save": true, onclick: submit }, "Hinzufügen")));
}

function dayCard(plan, dk, name, redraw) {
  const blocks = (plan.blocks?.[dk] || []).map((b, i) => ({ ...b, i })).sort((a, b) => a.start.localeCompare(b.start));
  return h("section", { class: "pl-day", "data-block-day": dk },
    h("div", { class: "pl-dayh" }, name),
    blocks.map((b) => h("div", { class: "pl-block", "data-block": true, style: { background: PEOPLE[plan.kid].tint, color: PEOPLE[plan.kid].dark } },
      h("span", { class: "pl-bt" }, `${b.start}–${b.end}`), h("span", { class: "pl-bn" }, b.label),
      h("button", { type: "button", class: "pl-x", "data-remove": true, "aria-label": `${b.label} entfernen`, onclick: () => {
        const next = clone(plan);
        next.blocks[dk] = next.blocks[dk].filter((_, j) => j !== b.i);
        save(next); redraw();
      } }, "×"))),
    openDay === dk && plan.id === selId
      ? blockForm(plan, dk, redraw)
      : h("button", { type: "button", class: "pl-add", "data-add-block": true, onclick: () => { openDay = dk; redraw(); } }, "+ Block"));
}

function editor(plan, redraw) {
  const err = h("p", { class: "error", role: "alert", "data-f": "error" });
  const name = h("input", { type: "text", "data-f": "name", value: plan.name || "", "aria-label": "Name", autocomplete: "off" });
  const from = h("input", { type: "date", "data-f": "from", value: plan.from, "aria-label": "Gültig von" });
  const to = h("input", { type: "date", "data-f": "to", value: plan.to, "aria-label": "Gültig bis" });
  name.addEventListener("change", () => { err.textContent = ""; const n = name.value.trim() || plan.name; save({ ...clone(plan), name: n }); });
  const range = (which, input) => () => {
    const f = which === "from" ? input.value : from.value, t = which === "to" ? input.value : to.value;
    if (!f || !t || f > t) { err.textContent = ORDER_ERR; input.value = plan[which]; return; }
    err.textContent = "";
    save({ ...clone(plan), from: f, to: t });
  };
  from.addEventListener("change", range("from", from));
  to.addEventListener("change", range("to", to));
  const cur = dayKey(new Date());
  return h("div", { class: "pl-editor", "data-editor": plan.id },
    h("div", { class: "pl-status" }, STATUS[planStatus(plan, new Date())]),
    h("label", { class: "pl-l" }, "Name", name),
    h("div", { class: "pl-row" }, h("label", { class: "pl-l" }, "Gültig von", from), h("label", { class: "pl-l" }, "Gültig bis", to)),
    err,
    h("div", { class: "pl-days" }, DAYS.map(([dk, n]) => dayCard(plan, dk, n, redraw))));
}

registerView("plan", (state) => {
  if (!kid) kid = KIDS.includes(state.me) ? state.me : KIDS[0];
  const redraw = () => store._emit();
  const plans = state.schedules.filter((s) => s.kid === kid).sort((a, b) => a.from.localeCompare(b.from));
  let plan = plans.find((p) => p.id === selId);
  if (!plan) { plan = activePlan(plans, kid, new Date()) || plans[plans.length - 1] || null; selId = plan ? plan.id : null; }
  const now = new Date();

  const newPlan = () => {
    if (creating) return;   // Doppeltipp: nur ein Semester anlegen
    creating = true;
    const from = plan ? dayKey(addDays(parseDay(plan.to), 1)) : dayKey(now);
    const base = plan || { kid, blocks: {} };
    const draft = copyPlan(base, { name: "Neues Semester", from, to: addMonths(from, 5) });
    draft.kid = kid;
    // Id gleich hier erzeugen: sofort auswählbar, auch ohne Netz (kein Warten auf die Antwort)
    const id = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    openDay = null;
    selId = id;
    save({ ...draft, id });   // die lokale Änderung löst das Neuzeichnen aus
    setTimeout(() => { creating = false; }, 600);
  };

  return h("div", { "data-view": "plan", class: "stack" },
    h("a", { class: "back", href: "#/woche" }, icon("back", 20, 2.5), "Woche"),
    h("h1", {}, "Stundenpläne"),
    h("div", { class: "pl-kids" }, KIDS.map((k) => h("button", { type: "button", class: "pl-kid" + (k === kid ? " on" : ""), "data-kid": k,
      "aria-pressed": k === kid ? "true" : "false", style: { borderColor: PEOPLE[k].strong, background: k === kid ? PEOPLE[k].tint : "#fff" },
      onclick: () => { kid = k; selId = null; openDay = null; redraw(); } }, avatar(k, 32), PEOPLE[k].name))),
    h("div", { class: "pl-list" }, plans.map((p) => h("button", { type: "button", class: "pl-plan" + (p.id === selId ? " on" : ""), "data-plan": p.id,
      onclick: () => { selId = p.id; openDay = null; redraw(); } },
      h("span", { class: "pl-pn" }, p.name), h("span", { class: "pl-ps" }, STATUS[planStatus(p, now)]))),
      h("button", { type: "button", class: "pl-new", "data-new-plan": true, onclick: newPlan }, "+ Neues Semester")),
    plan ? editor(plan, redraw) : h("div", { class: "placeholder" }, "Noch kein Stundenplan. Mit «+ Neues Semester» anlegen."));
});
