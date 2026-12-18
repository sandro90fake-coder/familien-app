import { store } from "../../store.js";
import { PEOPLE } from "../../config.js";
import { registerView } from "../shell.js";
import { h, avatar } from "../dom.js";
import { guarded } from "../toast.js";
import { squarePhotoDataUrl } from "../../logic/image.js";
import { photoOf } from "../../logic/photos.js";
import { validSyncUrl } from "../../logic/sync.js";

const errors = {};   // Person → Meldung
const SAVE_FAILED = "Speichern hat nicht geklappt. Bitte später nochmals versuchen.";
let target = null;   // Person, für die gerade ein Foto gewählt wird
let input = null;    // ein einziges, dauerhaftes Dateifeld (überlebt Neuzeichnen, solange iPhone-Auswahl/Kamera offen ist)

// Fehlermeldungen verschwinden beim Verlassen der Ansicht
window.addEventListener("hashchange", () => {
  if (!/^#\/familie/.test(location.hash)) for (const k of Object.keys(errors)) delete errors[k];
});

function fileInput() {
  if (input) return input;
  input = h("input", { type: "file", accept: "image/*", class: "pic-file-hidden", "data-photo-input": true, "aria-label": "Foto wählen",
    onchange: async () => {
      const f = input.files && input.files[0];
      const key = target;
      input.value = "";
      if (!f || !key) return;
      delete errors[key];
      let url;
      try { url = await squarePhotoDataUrl(f); }
      catch (e) {
        errors[key] = e && e.message === "IMAGE_TOO_LARGE" ? "Das Bild ist zu gross" : "Das Bild konnte nicht gelesen werden";
        store._emit(); return;
      }
      try { await store.savePhoto(key, url); }
      catch (e) {
        if (e && e.message === "OFFLINE") await guarded(Promise.reject(e));
        else { console.warn(e); errors[key] = SAVE_FAILED; }
      }
      store._emit();
    } });
  document.body.append(input);
  return input;
}

function pick(key) { const i = fileInput(); target = key; i.click(); }

async function remove(key) {
  delete errors[key];
  try { await store.savePhoto(key, null); }
  catch (e) {
    if (e && e.message === "OFFLINE") await guarded(Promise.reject(e));
    else { console.warn(e); errors[key] = SAVE_FAILED; }
  }
  store._emit();
}

function card(key) {
  const p = PEOPLE[key];
  const has = !!photoOf(key);
  return h("section", { class: "fam-card", "data-fam": key, "aria-label": p.name },
    h("button", { type: "button", class: "btn-quiet", "aria-label": `Foto für ${p.name} wählen`, onclick: () => pick(key) }, avatar(key, 96)),
    h("h2", {}, p.name),
    h("div", { class: "fam-btns" },
      h("button", { type: "button", class: "btn", "data-photo-pick": key, onclick: () => pick(key) }, "Foto wählen"),
      has && h("button", { type: "button", class: "btn-quiet", "data-photo-remove": key, onclick: () => remove(key) }, "Foto entfernen")),
    h("div", { class: "error", role: "alert", "data-photo-error": key }, errors[key] || ""));
}

let syncError = "";
window.addEventListener("hashchange", () => { if (!/^#\/familie/.test(location.hash)) syncError = ""; });

async function saveSync(url) {
  syncError = "";
  try { await store.saveSyncUrl(url); }
  catch (e) {
    if (e && e.message === "OFFLINE") await guarded(Promise.reject(e));
    else { console.warn(e); syncError = SAVE_FAILED; }
  }
  store._emit();
}

function syncSection() {
  const saved = store.state.config && store.state.config.sync && store.state.config.sync.url || "";
  const field = h("input", { type: "url", class: "sync-input", "data-sync-url": true, "aria-label": "Link zum Abholen der Termine",
    placeholder: "https://script.google.com/macros/s/…?key=…", value: saved, autocomplete: "off", autocapitalize: "off", spellcheck: "false" });
  return h("section", { class: "fam-sync", "data-fam-sync": true, "aria-label": "Termine sofort abholen" },
    h("h2", {}, "Termine sofort abholen"),
    h("p", { class: "fam-sync-t" }, "Neue Einladungen erscheinen von allein nach etwa 15 Minuten. Mit dem Link aus Apps Script gibt es oben bei «Heute» und «Woche» einen Knopf, der sie sofort abholt."),
    field,
    h("div", { class: "fam-btns" },
      h("button", { type: "button", class: "btn", "data-sync-save": true, onclick: () => {
        const v = field.value.trim();
        if (!validSyncUrl(v)) { syncError = "Bitte den Link aus Apps Script einfügen"; store._emit(); return; }
        saveSync(v);
      } }, "Speichern"),
      saved && h("button", { type: "button", class: "btn-quiet", "data-sync-remove": true, onclick: () => saveSync(null) }, "Entfernen")),
    h("div", { class: "error", role: "alert", "data-sync-error": true }, syncError));
}

registerView("familie", () => {
  fileInput();
  return h("div", { "data-view": "familie", class: "stack" },
    h("div", { class: "view-head" }, h("div", {}, h("div", { class: "kicker" }, "Für alle"), h("h1", {}, "Familie & Fotos"))),
    h("div", { class: "fam-grid" }, Object.keys(PEOPLE).map((k) => card(k))),
    syncSection());
});
