import { h } from "./dom.js";

export const OFFLINE_MSG = "Dafür braucht es Internet";
let el = null, timer = null;

export function toast(msg) {
  el?.remove();
  el = h("div", { class: "toast", role: "status", "data-toast": true }, msg);
  document.body.append(el);
  clearTimeout(timer);
  timer = setTimeout(() => { el?.remove(); el = null; }, 3200);
}

/** Promise-Fehler abfangen: OFFLINE → Meldung, sonst Warnung in der Konsole. */
export function guarded(p) {
  return Promise.resolve(p).catch((e) => {
    if (e && e.message === "OFFLINE") toast(OFFLINE_MSG);
    else console.warn(e);
  });
}
