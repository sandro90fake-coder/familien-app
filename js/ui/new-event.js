import { store } from "../store.js";
import { PEOPLE, ALL } from "../config.js";
import { addDays, dayKey, parseDay } from "../logic/dates.js";
import { h, avatar } from "./dom.js";
import { toDate, hhmm } from "./fmt.js";

let dialog = null;

/** Dialog «Neuer Termin» (an document.body, damit Hintergrund-Redraws zurückgestellt werden).
 *  existing: Termin aus der App → «Termin bearbeiten» mit Löschen (opts.confirmDelete: gleich mit Rückfrage öffnen). */
export function openNewEvent(date = new Date(), existing = null, opts = {}) {
  if (dialog) return;
  const edit = !!existing;
  const e0 = edit ? { start: toDate(existing.start) || date, end: toDate(existing.end) } : null;
  if (edit) date = e0.start;
  const chosen = new Set(edit ? ((existing.people || []).includes("ALL") ? ALL : (existing.people || [])) : []);
  const title = h("input", { type: "text", "data-f": "title", placeholder: "z. B. Schwimmen", autocomplete: "off", value: edit ? existing.title || "" : "" });
  const day = h("input", { type: "date", "data-f": "date", value: dayKey(date) });
  const allday = h("input", { type: "checkbox", "data-f": "allday", checked: edit && !!existing.allDay });
  const from = h("input", { type: "time", "data-f": "from", value: edit && !existing.allDay ? hhmm(e0.start) : "09:00" });
  const to = h("input", { type: "time", "data-f": "to", value: edit && !existing.allDay && e0.end ? hhmm(e0.end) : "10:00" });
  const times = h("div", { class: "ne-times" },
    h("label", {}, "Von", from), h("label", {}, "Bis", to));
  times.hidden = allday.checked;
  allday.addEventListener("change", () => { times.hidden = allday.checked; });
  const error = h("p", { class: "error", role: "alert", "data-f": "error" });

  const btns = {};
  const paint = () => {
    for (const k of [...ALL, "ALL"]) {
      const on = k === "ALL" ? ALL.every((x) => chosen.has(x)) : chosen.has(k);
      btns[k].setAttribute("aria-pressed", on ? "true" : "false");
      btns[k].classList.toggle("on", on);
    }
  };
  for (const k of ALL) {
    const p = PEOPLE[k];
    btns[k] = h("button", { type: "button", class: "ne-who", "data-who": k, style: { borderColor: p.strong },
      onclick: () => { chosen.has(k) ? chosen.delete(k) : chosen.add(k); paint(); } }, avatar(k, 30), p.name);
  }
  btns.ALL = h("button", { type: "button", class: "ne-who ne-all", "data-who": "ALL",
    onclick: () => { ALL.every((x) => chosen.has(x)) ? chosen.clear() : ALL.forEach((x) => chosen.add(x)); paint(); } }, "Alle");
  paint();

  const finish = () => { const d = dialog; dialog = null; if (d) { d.close(); d.remove(); } };
  const save = () => {
    const t = title.value.trim();
    if (!t) return fail("Bitte Titel eingeben");
    if (!day.value) return fail("Bitte Datum wählen");
    if (chosen.size === 0) return fail("Bitte mindestens eine Person wählen");
    const d0 = parseDay(day.value);
    let start, end;
    if (allday.checked) {
      start = d0; end = addDays(d0, 1);
    } else {
      const [fh, fm] = (from.value || "09:00").split(":").map(Number);
      const [th, tm] = (to.value || "10:00").split(":").map(Number);
      start = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate(), fh, fm);
      end = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate(), th, tm);
      if (end <= start) return fail("Ende muss nach dem Start liegen");
    }
    const data = { title: t, start, end, allDay: allday.checked, people: ALL.filter((k) => chosen.has(k)) };
    if (edit) store.saveEvent(existing.id, data); else store.addEvent(data);
    finish();
  };
  const actions = h("div", { class: "ne-btns" });
  const showButtons = () => {
    actions.replaceChildren(
      edit && h("button", { type: "button", class: "pop-later td-del", "data-delete": true, onclick: showConfirm }, "Löschen"),
      h("button", { type: "button", class: "pop-later", "data-cancel": true, onclick: finish }, "Abbrechen"),
      h("button", { type: "button", class: "btn", "data-save": true, onclick: save }, "Speichern"));
  };
  function showConfirm() {
    actions.replaceChildren(h("div", { class: "td-confirm" }, "Termin löschen?"),
      h("button", { type: "button", class: "pop-later", "data-confirm-no": true, onclick: showButtons }, "Abbrechen"),
      h("button", { type: "button", class: "btn td-danger", "data-confirm-yes": true, onclick: () => {
        store.saveEvent(existing.id, { deleted: true, deletedBy: "app" });
        finish();
        if (location.hash.startsWith("#/termin/")) location.hash = "#/heute";
      } }, "Löschen"));
  }
  const fail = (msg) => { error.textContent = msg; };

  dialog = h("dialog", { class: "popup newev", "aria-labelledby": "newevtitle" },
    h("h2", { id: "newevtitle" }, edit ? "Termin bearbeiten" : "Neuer Termin"),
    h("label", { class: "ne-l" }, "Titel", title),
    h("label", { class: "ne-l" }, "Datum", day),
    h("label", { class: "ne-check" }, allday, "Ganztägig"),
    times,
    h("div", { class: "ne-l" }, "Wer ist dabei?", h("div", { class: "ne-whos" }, ALL.map((k) => btns[k]), btns.ALL)),
    error, actions);
  if (opts.confirmDelete && edit) showConfirm(); else showButtons();
  dialog.addEventListener("close", (ev) => { if (dialog === ev.target) dialog = null; ev.target.remove(); });
  document.body.append(dialog);
  dialog.showModal();
}
