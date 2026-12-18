import { store } from "../../store.js";
import { PEOPLE, ALL } from "../../config.js";
import { registerView } from "../shell.js";
import { h, icon, avatar } from "../dom.js";
import { whenText, peopleOf, namesOf, inviterName } from "../fmt.js";
import { openNewEvent } from "../new-event.js";

registerView("termin", (state, params) => {
  const back = h("a", { class: "back", href: "#/heute" }, icon("back", 20, 2.5), "Heute");
  const e = state.events.find((x) => x.id === params.id);
  if (!e || e.deleted) {
    return h("div", { "data-view": "termin", class: "stack" }, back, h("div", { class: "placeholder" }, "Termin nicht gefunden"));
  }
  const cur = peopleOf(e);
  const set = (keys) => store.assignEvent(e.id, ALL.filter((k) => keys.includes(k)));
  const toggles = Object.entries(PEOPLE).map(([k, p]) => {
    const on = cur.includes(k);
    return h("button", { class: "who" + (on ? " on" : ""), "data-toggle": k, "aria-pressed": on ? "true" : "false",
      style: { borderColor: on ? p.strong : "#F0E6DA", background: on ? p.tint : "#fff" },
      onclick: () => set(on ? cur.filter((x) => x !== k) : [...cur, k]) },
      avatar(k, 40), h("span", { class: "who-name" }, p.name), on && icon("check", 22, 3));
  });
  const allOn = cur.length === ALL.length;
  let source = null;
  if (e.source === "invite") {
    source = h("div", { class: "src" },
      h("div", { class: "src-ic" }, icon("mail", 20, 2)),
      h("div", {},
        h("div", { class: "src-h" }, e.invitedBy ? `Aus Einladung von ${inviterName(e)}` : "Aus Einladung"),
        e.subject && h("div", { class: "src-s" }, `Betreff «${e.subject}»` +
          (!e.manual && cur.length ? ` · automatisch ${namesOf(cur)} zugeordnet` : ""))));
  }
  // Termine aus der App (nicht aus Einladungen) lassen sich hier ändern und löschen
  const own = e.source === "app" ? h("div", { class: "t-own" },
    h("button", { type: "button", class: "pop-later", "data-edit-event": true, onclick: () => openNewEvent(new Date(), e) }, "Bearbeiten"),
    h("button", { type: "button", class: "pop-later td-del", "data-delete-event": true, onclick: () => openNewEvent(new Date(), e, { confirmDelete: true }) }, "Löschen")) : null;
  return h("div", { "data-view": "termin", class: "stack" }, back,
    h("div", {}, h("h1", {}, e.title),
      h("div", { class: "t-when" }, icon("clock", 18), whenText(e)),
      e.location && h("div", { class: "t-where", "data-location": true }, `Ort: ${e.location}`)),
    own,
    source,
    h("h2", { class: "who-h" }, "Wer ist dabei?"),
    h("div", { class: "who-grid" }, toggles),
    h("button", { class: "who-all" + (allOn ? " on" : ""), "data-all": true, "aria-pressed": allOn ? "true" : "false",
      onclick: () => set(allOn ? [] : [...ALL]) }, "Alle vier"),
    h("div", { class: "hint" }, "Was du hier einstellst, hat Vorrang vor dem Betreff. Verschiebt sich der Termin im Kalender, übernimmt die App die neue Zeit."));
});
