import { store } from "../../store.js";
import { PEOPLE } from "../../config.js";
import { registerView } from "../shell.js";
import { h, icon, avatar } from "../dom.js";

/** Zeitwert (Date, Firestore-Timestamp, ISO-Text) in Millisekunden; fehlend/ausstehend = jetzt. */
function ms(v) {
  if (v == null) return Number.MAX_SAFE_INTEGER;
  if (typeof v.toMillis === "function") return v.toMillis();
  const t = v instanceof Date ? v.getTime() : Date.parse(v);
  return Number.isNaN(t) ? 0 : t;
}

const box = (done) => h("span", { class: "box sh-box" + (done ? " on" : "") }, done && icon("check", 14, 3.2));

function item(it, done) {
  return h("button", { type: "button", class: "sh-item" + (done ? " done" : ""), "data-item": it.id,
    "aria-pressed": done ? "true" : "false", onclick: () => store.toggleShopping(it.id) },
    box(done), h("span", { class: "sh-n" }, it.name),
    !done && PEOPLE[it.by] && avatar(it.by, 26));
}

const split = (state) => ({
  open: state.shopping.filter((s) => !s.done).sort((a, b) => ms(a.createdAt) - ms(b.createdAt)),
  done: state.shopping.filter((s) => s.done).sort((a, b) => ms(b.updatedAt) - ms(a.updatedAt)),
});
const kickerText = (open) => `${open.length} offen · für alle sichtbar`;
const openList = (open) => open.length ? open.map((it) => item(it, false)) : h("div", { class: "placeholder", "data-empty": true }, "Alles eingekauft");
const basketEl = (done) => h("section", { class: "sh-basket", "data-basket": true },
  h("div", { class: "sh-bh" }, "Im Korb"),
  done.map((it) => item(it, true)),
  h("button", { type: "button", class: "btn-quiet", "data-clear": true, onclick: () => store.clearBasket() }, "Im Korb leeren"));

let refs = null;   // Elemente der gezeichneten Ansicht, für die Direkt-Aktualisierung

/** Liste an Ort und Stelle aktualisieren: das Eingabefeld bleibt dasselbe Element (iOS-Tastatur bleibt offen). */
function update(state) {
  if (!refs || !refs.input.isConnected) return false;
  const { open, done } = split(state);
  refs.kicker.textContent = kickerText(open);
  refs.list.replaceChildren(...[].concat(openList(open)));
  refs.basket?.remove();
  refs.basket = null;
  if (done.length) { refs.basket = basketEl(done); refs.cols.append(refs.basket); }
  return true;
}

registerView("einkauf", (state) => {
  const { open, done } = split(state);

  const input = h("input", { id: "sh-new", type: "text", "data-f": "new", placeholder: "Artikel hinzufügen …", autocomplete: "off", enterkeyhint: "done" });
  const add = () => {
    const name = input.value.trim();
    if (!name) return;
    input.value = "";
    store.addShopping(name);   // Fokus bleibt im Feld; die Liste wird beim Eintreffen der Änderung direkt aktualisiert
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); add(); } });

  const addRow = h("div", { class: "sh-add" },
    h("label", { for: "sh-new", class: "sh-vh" }, "Neuer Artikel"), input,
    h("button", { type: "button", class: "sh-plus", "aria-label": "Hinzufügen", onmousedown: (e) => e.preventDefault(), onclick: add }, icon("plus", 22, 2.6)));

  const kicker = h("div", { class: "kicker" }, kickerText(open));
  const list = h("div", { class: "sh-list", "data-open": true }, openList(open));
  const cols = h("div", { class: "sh-cols" }, h("div", { class: "sh-left" }, addRow, list));
  const basket = done.length ? basketEl(done) : null;
  if (basket) cols.append(basket);
  refs = { input, kicker, list, cols, basket };

  return h("div", { "data-view": "einkauf", class: "stack" },
    h("div", { class: "view-head" }, h("div", {}, kicker, h("h1", {}, "Einkauf"))),
    cols);
}, { live: update });
