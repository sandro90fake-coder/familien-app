import { store } from "../store.js";
import { PEOPLE, ALL } from "../config.js";
import { h, icon, avatar } from "./dom.js";
import { isBareRoute } from "./shell.js";
import { toDate, whenText, inviterName, titleOf } from "./fmt.js";

const dismissed = new Set();   // in dieser Seitensitzung schon gezeigte/erledigte Termine
let dialog = null;

const isOpenCandidate = (e) => (e.people || []).length === 0 && e.prompted === false && !e.deleted;

function candidate() {
  const list = store.state.events.filter((e) => isOpenCandidate(e) && !dismissed.has(e.id));
  const key = (e) => (toDate(e.updatedAt) || toDate(e.start) || new Date(0)).getTime();
  list.sort((a, b) => key(a) - key(b));
  return list[0];
}

function close(then) {
  if (!dialog) return;
  dismissed.add(dialog.dataset.id);
  const d = dialog;
  dialog = null;
  d.close();
  d.remove();
  if (then) then();
}

function open(e) {
  const done = (fn) => () => close(() => { fn(); check(); });
  const assign = (people) => done(() => store.assignEvent(e.id, people));
  const who = e.invitedBy ? `Einladung von ${inviterName(e)}` : "Einladung";
  const pick = Object.entries(PEOPLE).map(([k, p]) =>
    h("button", { class: "pop-pick", "data-pick": k, style: { borderColor: p.strong }, onclick: assign([k]) },
      avatar(k, 38), h("span", {}, p.name)));
  dialog = h("dialog", { class: "popup", "data-id": e.id, "aria-labelledby": "poptitle" },
    h("div", { class: "pop-head" },
      h("div", { class: "pop-ic" }, icon("mail", 24, 2.2)),
      h("div", {}, h("div", { class: "pop-kicker" }, "Neuer Termin ohne Person"), h("h2", { id: "poptitle" }, titleOf(e)))),
    h("div", { class: "pop-sub" }, `${whenText(e)} · ${who}. Für wen ist der Termin?`),
    h("div", { class: "pop-grid" }, pick,
      h("button", { class: "pop-all", "data-pick": "ALL", onclick: assign([...ALL]) }, "Alle")),
    h("button", { class: "pop-later", "data-later": true, onclick: done(() => {
      store.saveEvent(e.id, { prompted: true });
      location.hash = "#/ohne-person";
    }) }, "Später zuweisen"));
  // Escape: nur für diese Seitensitzung verworfen; der Termin erscheint beim nächsten App-Start wieder (gewollt).
  // Escape / Schliessen ohne Wahl: nicht erneut zeigen (Termin bleibt in «Ohne Person»)
  dialog.addEventListener("cancel", (ev) => { ev.preventDefault(); close(() => check()); });
  // Von der App-Hülle bei Routenwechsel geschlossen: nicht als erledigt werten, später erneut zeigen
  dialog.addEventListener("close", (ev) => {
    if (dialog !== ev.target) return;
    dialog = null;
    ev.target.remove();
    setTimeout(check, 0);
  });
  document.body.append(dialog);
  dialog.showModal();
}

function check() {
  if (dialog) {
    // Auf einem anderen Gerät zugewiesen / gelöscht / schon gefragt: offenes Pop-up schliessen
    const cur = store.state.events.find((x) => x.id === dialog.dataset.id);
    if (!cur || !isOpenCandidate(cur)) dialog.close();
    return;
  }
  if (!PEOPLE[store.state.me] || isBareRoute()) return;   // nie im Kinder-Modus
  const e = candidate();
  if (e) open(e);
}

let started = false;
export function initPopup() {
  if (started) return;
  started = true;
  store.subscribe(check);
  window.addEventListener("hashchange", () => {
    if (dialog && isBareRoute()) dialog.close();   // Kinder-Modus: Pop-up schliessen, ohne es als erledigt zu werten
    setTimeout(check, 0);
  });
}
