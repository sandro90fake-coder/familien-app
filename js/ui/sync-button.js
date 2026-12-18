import { store } from "../store.js";
import { fb } from "../firebase.js";
import { h } from "./dom.js";
import { toast, OFFLINE_MSG } from "./toast.js";
import { MSG, interpret } from "../logic/sync.js";

const TIMEOUT_MS = 40000;
let running = false;

const syncUrl = () => store.state.config && store.state.config.sync && store.state.config.sync.url || null;

async function get(url, opts, signal) {
  return fetch(url, { method: "GET", signal, ...opts });
}

/** Holt die Termine sofort ab; gibt die anzuzeigende Meldung zurück. */
export async function runSync(url) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    let res;
    try { res = await get(url, {}, ctl.signal); }
    catch (e) {
      if (!(e instanceof TypeError)) throw e;   // Zeitüberschreitung/anderes: nicht erneut versuchen
      await get(url, { mode: "no-cors" }, ctl.signal);   // Antwort nicht lesbar (CORS), Lauf ging trotzdem los
      return MSG.requested;   // Antwort nicht lesbar: nicht behaupten, es sei abgeholt
    }
    return interpret(await res.text()) ?? MSG.failed;   // kein JSON (z. B. Google-Anmeldeseite): nicht geklappt
  } catch (e) {
    console.warn("sync", e);
    return MSG.failed;
  } finally { clearTimeout(timer); }
}

/** Runder Knopf für die Kopfzeile; nur wenn ein Link gespeichert ist. */
export function syncButton() {
  const url = syncUrl();
  if (!url) return null;
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  for (const [k, v] of Object.entries({ "aria-hidden": "true", width: 22, height: 22, viewBox: "0 0 24 24", fill: "none",
    stroke: "currentColor", "stroke-width": 2.2, "stroke-linecap": "round", "stroke-linejoin": "round", class: "sync-ic" })) svg.setAttribute(k, v);
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", "M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4");
  svg.append(path);
  const btn = h("button", { type: "button", class: "sync-btn" + (running ? " spinning" : ""), "data-sync": true,
    "aria-label": "Termine abholen", disabled: running, onclick: async () => {
      if (running) return;
      if (!fb.isOnline()) { toast(OFFLINE_MSG); return; }
      running = true; btn.disabled = true; btn.classList.add("spinning");
      try { toast(await runSync(url)); }
      finally {
        running = false; btn.disabled = false; btn.classList.remove("spinning");
        store._emit();   // während des Abholens neu gezeichnete Knöpfe zurücksetzen
      }
    } }, svg);
  return btn;
}
