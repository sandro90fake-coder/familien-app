// «Termine abholen»: Link prüfen und Antwort des Apps-Script-Skripts deuten (rein, ohne Netz).
export const SYNC_PREFIX = "https://script.google.com/macros/s/";
export const MSG = {
  done: "Termine abgeholt",
  requested: "Abholen angefordert – neue Termine erscheinen gleich",
  busy: "Wird gerade schon abgeholt",
  failed: "Abholen hat nicht geklappt – Link in «Familie & Fotos» prüfen",
};

/** Gültiger Link aus Apps Script (Web-App-Adresse mit ?key=…)? */
export function validSyncUrl(url) {
  const u = String(url || "").trim();
  return u.startsWith(SYNC_PREFIX) && /[?&]key=[^&\s]+/.test(u);
}

/** Antworttext des Skripts → Meldung. Kein lesbares JSON: null (unbekannt). */
export function interpret(text) {
  let r;
  try { r = JSON.parse(text); } catch { return null; }
  if (!r || typeof r !== "object") return null;
  if (r.ok === true) return r.busy ? MSG.busy : MSG.done;
  return MSG.failed;
}
