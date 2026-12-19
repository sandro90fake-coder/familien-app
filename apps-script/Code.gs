/**
 * Familien-App – Einladungs-Abholung (Google Apps Script, Gmail-Konto der App).
 * Skript-Eigenschaften: FB_API_KEY, FB_PROJECT, FB_EMAIL, FB_PASSWORD, MAILS (JSON {"a@b.ch":"C"}).
 * Einmalig setup() ausführen: legt den 15-Minuten-Trigger für syncInvites an.
 * Zeitfenster: Kalender von gestern bis in 120 Tage; Firestore wird nur für dieses Fenster gelesen (Lesequote).
 *
 * Reine Logik (parseSubject, planSync, toFirestoreFields, mapInvitedBy) ist von der
 * I/O-Schicht getrennt und wird mit node:vm getestet. Apps-Script-Globals werden nur
 * innerhalb von Funktionen benutzt.
 */

var ALIASES = {
  claudia: ["C"], mami: ["C"],
  sandro: ["S"], papi: ["S"],
  mauro: ["M"], nino: ["N"],
  familie: ["C", "S", "M", "N"], alle: ["C", "S", "M", "N"]
};

// ---------- reine Logik ----------

// Weiterleitungs-/Antwort-Präfixe und Mail-Markierungen vor dem Namen ignorieren:
// «FW: [EXTERNAL] Nino Augenarzt» → «Nino Augenarzt»
var PREFIX_RE = /^\s*(?:(?:fwd?|wg|aw|re|tr|antw)\s*:\s*|\[[^\]]{1,30}\]\s*)+/i;

function parseSubject(subject) {
  var s = String(subject == null ? "" : subject).replace(PREFIX_RE, "");
  var people = [];
  var pos = 0; // Ende der letzten erkannten Namensgruppe
  var cur = 0;
  var wordRe = /^\s*([A-Za-zÄÖÜäöüéèà]+)(?![A-Za-zÄÖÜäöüéèà])/;
  var sepRe = /^(?:\s*[+,&]\s*|\s+und\s+)/i;
  while (true) {
    var m = wordRe.exec(s.slice(cur));
    if (!m) break;
    var key = m[1].toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(ALIASES, key)) break;
    ALIASES[key].forEach(function (p) { if (people.indexOf(p) < 0) people.push(p); });
    cur += m[0].length;
    pos = cur;
    var sm = sepRe.exec(s.slice(cur));
    if (!sm) break;
    cur += sm[0].length;
  }
  if (!people.length) return { people: [], title: s };
  var rest = s.slice(pos).replace(/^[\s:,;\-\u2013\u2014]+/, ""); // führende Trenner («Nino-Geburtstag» → «Geburtstag»)
  return { people: people, title: rest === "" ? s : rest };
}

function hashUid(uid) { // FNV-1a 32 Bit, hex
  var h = 0x811c9dc5;
  var str = String(uid);
  for (var i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ("00000000" + (h >>> 0).toString(16)).slice(-8);
}

function mapInvitedBy(email, mails) {
  if (!email) return "";
  var map = mails || {};
  var lower = String(email).toLowerCase();
  for (var k in map) {
    if (Object.prototype.hasOwnProperty.call(map, k) && k.toLowerCase() === lower) return map[k];
  }
  return email;
}

// Zeitstempel-Marker für toFirestoreFields
function tsValue(iso) { return { __timestamp: iso }; }

function sameInstant_(a, b) {
  return !!a && !!b && new Date(a).getTime() === new Date(b).getTime();
}

function samePeople_(a, b) {
  return JSON.stringify(a || []) === JSON.stringify(b || []);
}

/**
 * calEvents: {uid, recurring, start, end, allDay, subject, location, creatorEmail}
 *   start/end sind bereits ISO-Strings in Europe/Zurich (im GAS-Teil mit Utilities.formatDate
 *   erzeugt); der Datumsschlüssel für Serien-IDs ist darum start.slice(0, 10).
 * existingDocs: {id, people, manual, titleManual, deleted, deletedBy, start, end, title, subject, allDay,
 *   location, invitedBy} (start/end als ISO-Strings)
 * win: {from, to} ISO – nur Dokumente mit start in diesem Fenster können als verschwunden gelten.
 * Ergebnis: {upserts, deletes, skippedDeletes}; deletes werden mit deleted:true, deletedBy:"script" geschrieben.
 */
function planSync(calEvents, existingDocs, nowIso, mails, win) {
  var existing = {};
  (existingDocs || []).forEach(function (d) { existing[d.id] = d; });
  var seen = {};
  var upserts = [];
  var deletes = [];
  (calEvents || []).forEach(function (ev) {
    var id = "gcal_" + hashUid(ev.uid) + (ev.recurring ? "_" + String(ev.start).slice(0, 10) : "");
    seen[id] = true;
    var parsed = parseSubject(ev.subject);
    var old = existing[id];
    var invitedBy = mapInvitedBy(ev.creatorEmail, mails);
    var location = ev.location || "";
    if (old && old.deleted && old.deletedBy !== "script") return; // von anderer Seite gelöscht: bleibt gelöscht
    var fields = {
      title: parsed.title,
      subject: ev.subject,
      start: tsValue(ev.start),
      end: tsValue(ev.end),
      allDay: !!ev.allDay,
      location: location,
      invitedBy: invitedBy,
      updatedAt: tsValue(nowIso),
      deleted: false
    };
    if (!old) {
      fields.people = parsed.people;
      fields.prompted = parsed.people.length === 0 ? false : true;
      fields.manual = false;
      fields.source = "invite";
    } else {
      var peopleToo = old.manual !== true;
      var titleToo = old.titleManual !== true;   // in der App geänderter Titel hat Vorrang
      if (peopleToo) fields.people = parsed.people;
      if (!titleToo) delete fields.title;
      if (old.deleted) {
        fields.deletedBy = null; // vom Skript gelöscht, kommt zurück
      } else if (
        (!titleToo || old.title === parsed.title) && old.subject === ev.subject &&
        sameInstant_(old.start, ev.start) && sameInstant_(old.end, ev.end) &&
        !!old.allDay === !!ev.allDay && (old.location || "") === location &&
        (old.invitedBy || "") === invitedBy &&
        (!peopleToo || samePeople_(old.people, parsed.people))
      ) {
        return; // unverändert: nicht schreiben
      }
    }
    upserts.push({ id: id, fields: fields, updateMask: Object.keys(fields) });
  });
  var from = win && win.from ? new Date(win.from).getTime() : -Infinity;
  var to = win && win.to ? new Date(win.to).getTime() : Infinity;
  var candidates = (existingDocs || []).filter(function (d) {
    if (seen[d.id] || d.deleted || !d.start) return false;
    var t = new Date(d.start).getTime();
    return t >= from && t <= to;
  });
  var skippedDeletes = false;
  if ((calEvents || []).length === 0 && candidates.length > 3) {
    skippedDeletes = true; // Kalender leer gelesen: wahrscheinlich Lesefehler
  } else {
    candidates.forEach(function (d) { deletes.push(d.id); });
  }
  return { upserts: upserts, deletes: deletes, skippedDeletes: skippedDeletes };
}

function toFirestoreValue(v) {
  if (v === null) return { nullValue: null };
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") {
    return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  }
  if (Array.isArray(v)) {
    return { arrayValue: v.length ? { values: v.map(toFirestoreValue) } : {} };
  }
  if (typeof v === "object" && v.__timestamp !== undefined) {
    return { timestampValue: new Date(v.__timestamp).toISOString() };
  }
  throw new Error("Nicht unterstützter Wert: " + JSON.stringify(v));
}

function toFirestoreFields(obj) {
  var out = {};
  Object.keys(obj).forEach(function (k) {
    if (obj[k] !== undefined) out[k] = toFirestoreValue(obj[k]);
  });
  return out;
}

var SYNC_PAST_DAYS = 1;
var SYNC_FUTURE_DAYS = 120;

/** Fenster [now-1d, now+120d]: gilt für Kalender, Firestore-Abfrage und planSync (Löschlogik). */
function syncWindow_(now) {
  return {
    from: new Date(now.getTime() - SYNC_PAST_DAYS * 24 * 3600 * 1000),
    to: new Date(now.getTime() + SYNC_FUTURE_DAYS * 24 * 3600 * 1000)
  };
}

// ---------- I/O (nur Apps Script) ----------

function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "syncInvites") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("syncInvites").timeBased().everyMinutes(15).create();
}

function fbSignIn_(props) {
  var res = UrlFetchApp.fetch(
    "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" + props.FB_API_KEY,
    {
      method: "post", contentType: "application/json", muteHttpExceptions: true,
      payload: JSON.stringify({ email: props.FB_EMAIL, password: props.FB_PASSWORD, returnSecureToken: true })
    });
  if (res.getResponseCode() !== 200) {
    throw new Error("Anmeldung fehlgeschlagen: " + res.getResponseCode() + " " + res.getContentText());
  }
  return JSON.parse(res.getContentText()).idToken;
}

function fsBase_(project) {
  return "https://firestore.googleapis.com/v1/projects/" + project + "/databases/(default)/documents";
}

function fetchExistingInvites_(project, token, from, to) {
  var res = UrlFetchApp.fetch(fsBase_(project) + ":runQuery", {
    method: "post", contentType: "application/json", muteHttpExceptions: true,
    headers: { Authorization: "Bearer " + token },
    payload: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "events" }],
        // Einzelfeld «end» >= Fensterbeginn: liefert auch laufende Termine, die früher begonnen haben
        // (der Kalender liefert sie ebenfalls). Quelle und «start <= to» werden unten im Code geprüft.
        where: { fieldFilter: { field: { fieldPath: "end" }, op: "GREATER_THAN_OR_EQUAL", value: { timestampValue: from.toISOString() } } }
      }
    })
  });
  if (res.getResponseCode() !== 200) throw new Error("runQuery fehlgeschlagen: " + res.getContentText());
  var docs = [];
  JSON.parse(res.getContentText()).forEach(function (row) {
    if (!row.document) return;
    var f = row.document.fields || {};
    if (!(f.source && f.source.stringValue === "invite")) return;
    if (f.start && f.start.timestampValue && new Date(f.start.timestampValue).getTime() > to.getTime()) return;
    var people = ((f.people && f.people.arrayValue && f.people.arrayValue.values) || [])
      .map(function (x) { return x.stringValue; });
    docs.push({
      id: row.document.name.split("/").pop(),
      people: people,
      manual: !!(f.manual && f.manual.booleanValue),
      titleManual: !!(f.titleManual && f.titleManual.booleanValue),
      deleted: !!(f.deleted && f.deleted.booleanValue),
      deletedBy: f.deletedBy ? f.deletedBy.stringValue : "",
      start: f.start ? f.start.timestampValue : "",
      end: f.end ? f.end.timestampValue : "",
      title: f.title ? f.title.stringValue : "",
      subject: f.subject ? f.subject.stringValue : "",
      allDay: !!(f.allDay && f.allDay.booleanValue),
      location: f.location && f.location.stringValue ? f.location.stringValue : "",
      invitedBy: f.invitedBy && f.invitedBy.stringValue ? f.invitedBy.stringValue : ""
    });
  });
  return docs;
}

var TZ = "Europe/Zurich";

/** Mitternacht (Zürich) des Kalendertags von `d` als ISO-Text mit Offset, z. B. 2026-12-18T00:00:00+01:00. */
function zurichMidnightIso_(d) {
  // getAllDay*Date liefert Mitternacht in der Zeitzone des SKRIPTS: den Kalendertag dort ablesen
  var ymd = Utilities.formatDate(d, Session.getScriptTimeZone(), "yyyy-MM-dd");
  var p = ymd.split("-");
  // Offset um Mitternacht = Offset am Vortag mittags (Zeitumstellung ist nachts um 2/3 Uhr)
  var offset = Utilities.formatDate(new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] - 1, 12)), TZ, "XXX");
  return ymd + "T00:00:00" + offset;
}

// Skripteigenschaft CALENDAR_ID (optional): Kalender des App-Kontos, wenn das Skript in einem
// anderen Google-Konto läuft (z.B. familie.scarpatetti.app@gmail.com, mit diesem Konto geteilt).
// Ohne CALENDAR_ID wird der Standardkalender des Kontos gelesen, in dem das Skript läuft.
function appCalendar_(calendarId) {
  if (!calendarId) return CalendarApp.getDefaultCalendar();
  var cal = CalendarApp.getCalendarById(calendarId);
  if (!cal) {
    throw new Error("Kalender " + calendarId + " nicht gefunden. Ist er mit diesem Google-Konto geteilt und unter «Weitere Kalender» hinzugefügt?");
  }
  return cal;
}

function readCalendarEvents_(from, to, calendarId) {
  var iso = function (d) { return Utilities.formatDate(d, TZ, "yyyy-MM-dd'T'HH:mm:ssXXX"); };
  return appCalendar_(calendarId).getEvents(from, to).map(function (ev) {
    var creators = ev.getCreators();
    var allDay = ev.isAllDayEvent();
    // Ganztägig: Kalendertage statt Zeitpunkte (unabhängig von der Zeitzone des App-Kontos), Ende exklusiv
    var start = allDay ? zurichMidnightIso_(ev.getAllDayStartDate()) : iso(ev.getStartTime());
    var end = allDay ? zurichMidnightIso_(ev.getAllDayEndDate()) : iso(ev.getEndTime());
    return {
      uid: ev.getId(),
      recurring: ev.isRecurringEvent(),
      start: start,
      end: end,
      allDay: allDay,
      subject: ev.getTitle(),
      location: ev.getLocation() || "",
      creatorEmail: creators && creators.length ? creators[0] : ""
    };
  });
}

function patchDoc_(project, token, id, fields, mask) {
  var q = mask.map(function (m) { return "updateMask.fieldPaths=" + encodeURIComponent(m); }).join("&");
  var res = UrlFetchApp.fetch(fsBase_(project) + "/events/" + id + "?" + q, {
    method: "patch", contentType: "application/json", muteHttpExceptions: true,
    headers: { Authorization: "Bearer " + token },
    payload: JSON.stringify({ fields: toFirestoreFields(fields) })
  });
  if (res.getResponseCode() < 200 || res.getResponseCode() >= 300) {
    throw new Error("Schreiben fehlgeschlagen " + id + ": " + res.getResponseCode() + " " + res.getContentText());
  }
}

function syncInvitesBody_() {
  var props = PropertiesService.getScriptProperties().getProperties();
  var mails = props.MAILS ? JSON.parse(props.MAILS) : {};
  var token = fbSignIn_(props);
  var now = new Date();
  var nowIso = now.toISOString();
  var win = syncWindow_(now);
  var from = win.from;
  var to = win.to;
  var existing = fetchExistingInvites_(props.FB_PROJECT, token, from, to);
  var plan = planSync(readCalendarEvents_(from, to, props.CALENDAR_ID), existing, nowIso, mails,
    { from: from.toISOString(), to: to.toISOString() });
  if (plan.skippedDeletes) console.warn("Kalender leer gelesen, Löschungen übersprungen");
  plan.upserts.forEach(function (u) {
    try { patchDoc_(props.FB_PROJECT, token, u.id, u.fields, u.updateMask); }
    catch (e) { console.error("Fehler bei " + u.id + ": " + e); }
  });
  plan.deletes.forEach(function (id) {
    try {
      patchDoc_(props.FB_PROJECT, token, id,
        { deleted: true, deletedBy: "script", updatedAt: tsValue(nowIso) },
        ["deleted", "deletedBy", "updatedAt"]);
    } catch (e) { console.error("Fehler bei " + id + ": " + e); }
  });
}

/** Zeitgesteuerter Lauf: nie gleichzeitig mit dem Knopf «Termine abholen» (doGet). */
function syncInvites() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) { console.warn("Abgleich läuft bereits, übersprungen"); return; }
  try { syncInvitesBody_(); }
  finally { lock.releaseLock(); }
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Web-App für den Knopf «Termine abholen»: nur mit dem richtigen Schlüssel (Skripteigenschaft SYNC_KEY). */
function doGet(e) {
  var key = PropertiesService.getScriptProperties().getProperty("SYNC_KEY");
  var given = e && e.parameter ? e.parameter.key : undefined;
  if (!key || given !== key) return jsonOut_({ ok: false, error: "forbidden" });
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return jsonOut_({ ok: true, busy: true });
  try {
    syncInvitesBody_();
    return jsonOut_({ ok: true, at: new Date().toISOString() });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}

/** Einmal ausführen: erzeugt den Schlüssel für den Knopf und speichert ihn als Skripteigenschaft SYNC_KEY. */
function createSyncKey() {
  var key = Utilities.getUuid().replace(/-/g, "");
  PropertiesService.getScriptProperties().setProperty("SYNC_KEY", key);
  Logger.log("Schlüssel gespeichert. Link für die App: <Web-App-URL>?key=" + key +
    " (Web-App-URL steht unter Bereitstellen › Bereitstellungen verwalten).");
  return key;
}
