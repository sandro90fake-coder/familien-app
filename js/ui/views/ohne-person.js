import { store } from "../../store.js";
import { PEOPLE, ALL } from "../../config.js";
import { registerView } from "../shell.js";
import { h, icon } from "../dom.js";
import { whenText, isUnassigned, peopleOf, namesOf, toDate, inviterName, titleOf } from "../fmt.js";

const justAssigned = new Set();   // in dieser Seitensitzung hier zugewiesen

function meta(e) {
  const parts = [];
  if (e.invitedBy) parts.push(`Einladung von ${inviterName(e)}`);
  if (e.subject) parts.push(`Betreff «${e.subject}»`);
  return parts.join(" · ");
}

function assign(e, people) {
  justAssigned.add(e.id);
  store.assignEvent(e.id, people);
}

function card(e) {
  const btns = Object.entries(PEOPLE).map(([k, p]) =>
    h("button", { class: "q-pick", "data-pick": k, "aria-label": p.name,
      style: { background: p.tint, color: p.dark, borderColor: p.strong }, onclick: () => assign(e, [k]) }, k));
  return h("div", { class: "unassigned", "data-unassigned": e.id },
    h("div", {}, h("a", { class: "u-title", href: `#/termin/${encodeURIComponent(e.id)}` }, titleOf(e)),
      h("div", { class: "u-when" }, whenText(e))),
    meta(e) && h("div", { class: "u-meta" }, meta(e)),
    h("div", { class: "u-btns" }, btns, h("button", { class: "q-all", "data-pick": "ALL", onclick: () => assign(e, [...ALL]) }, "Alle")));
}

registerView("ohne-person", (state) => {
  const open = state.events.filter(isUnassigned)
    .sort((a, b) => (toDate(a.start)?.getTime() || 0) - (toDate(b.start)?.getTime() || 0));
  const recent = state.events.filter((e) => !e.deleted && justAssigned.has(e.id) && (e.people || []).length > 0);
  return h("div", { "data-view": "ohne-person", class: "stack" },
    h("a", { class: "back", href: "#/heute" }, icon("back", 20, 2.5), "Heute"),
    h("div", {}, h("div", { class: "kicker" }, `${open.length} warten auf eine Person`), h("h1", {}, "Ohne Person")),
    open.length === 0
      ? h("div", { class: "all-done" }, "Alles zugewiesen")
      : h("div", { class: "unassigned-list" }, open.map(card)),
    recent.length > 0 && h("div", { class: "recent" },
      h("div", { class: "recent-h" }, "Eben zugewiesen"),
      recent.map((e) => h("div", { class: "recent-item", "data-assigned": e.id },
        h("div", { class: "r-text" }, `${titleOf(e)} → ${namesOf(peopleOf(e))}`),
        h("button", { class: "r-undo", onclick: () => {
          justAssigned.delete(e.id);
          store.saveEvent(e.id, { people: [], manual: false });
        } }, "Rückgängig")))),
    h("div", { class: "tip" }, "Tipp: Steht der Name am Anfang des Betreffs, z.B. «Nino: Fotograf», wird der Termin automatisch zugeordnet."));
});
