import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const src = fs.readFileSync(new URL("../apps-script/Code.gs", import.meta.url), "utf8");
const ctx = {};
vm.runInNewContext(src, ctx);
const j = (x) => JSON.parse(JSON.stringify(x));
const NOW = "2026-12-18T08:00:00.000Z";
const ev = (o = {}) => ({
  uid: "abc@google.com", recurring: false, start: "2026-12-20T10:00:00+01:00",
  end: "2026-12-20T11:00:00+01:00", allDay: false, subject: "Nino: Zahnarzt",
  location: "Praxis", creatorEmail: "c@x.ch", ...o,
});
const WIN = { from: "2026-12-17T08:00:00.000Z", to: "2027-12-18T08:00:00.000Z" };
const plan = (c, e = [], win = WIN) => j(ctx.planSync(c, e, NOW, { "c@x.ch": "C" }, win));
const ts = (iso) => ({ __timestamp: iso });

test("neuer Termin mit Person", () => {
  const r = plan([ev()]);
  assert.equal(r.upserts.length, 1);
  const u = r.upserts[0];
  assert.match(u.id, /^gcal_[0-9a-f]{8}$/);
  assert.deepEqual(u.fields.people, ["N"]);
  assert.equal(u.fields.title, "Zahnarzt");
  assert.equal(u.fields.subject, "Nino: Zahnarzt");
  assert.equal(u.fields.prompted, true);
  assert.equal(u.fields.manual, false);
  assert.equal(u.fields.source, "invite");
  assert.equal(u.fields.deleted, false);
  assert.equal(u.fields.invitedBy, "C");
  assert.deepEqual(u.fields.start, ts("2026-12-20T10:00:00+01:00"));
  assert.ok(u.updateMask.includes("people") && u.updateMask.includes("prompted"));
});
test("neuer Termin ohne Person: prompted false", () => {
  const u = plan([ev({ subject: "Fotograf" })]).upserts[0];
  assert.deepEqual(u.fields.people, []);
  assert.equal(u.fields.prompted, false);
});
test("unbekannte Mail bleibt Mail", () => {
  assert.equal(plan([ev({ creatorEmail: "z@y.ch" })]).upserts[0].fields.invitedBy, "z@y.ch");
});
test("Update behält manuelle people und fasst prompted/manual nicht an", () => {
  const id = plan([ev()]).upserts[0].id;
  const u = plan([ev({ subject: "Mauro: Zahnarzt" })], [{ id, people: ["S"], manual: true, deleted: false }]).upserts[0];
  assert.equal(u.fields.people, undefined);
  assert.ok(!u.updateMask.includes("people"));
  assert.ok(!u.updateMask.includes("prompted") && !u.updateMask.includes("manual"));
  assert.equal(u.fields.title, "Zahnarzt");
  assert.equal(u.fields.deleted, false);
});
test("Update überschreibt nicht-manuelle people", () => {
  const id = plan([ev()]).upserts[0].id;
  const u = plan([ev({ subject: "Mauro: Zahnarzt" })], [{ id, people: ["N"], manual: false, deleted: false }]).upserts[0];
  assert.deepEqual(u.fields.people, ["M"]);
  assert.ok(u.updateMask.includes("people"));
});
test("verschwundener Termin wird deleted, bereits gelöschte nicht", () => {
  const r = plan([], [{ id: "gcal_1", people: [], deleted: false, start: "2026-12-20T09:00:00.000Z" }, { id: "gcal_2", people: [], deleted: true, start: "2026-12-20T09:00:00.000Z" }]);
  assert.deepEqual(r.deletes, ["gcal_1"]);
  assert.equal(r.upserts.length, 0);
});
test("Serientermine: Instanzen haben verschiedene IDs", () => {
  const a = plan([ev({ recurring: true, start: "2026-12-20T10:00:00+01:00" }), ev({ recurring: true, start: "2026-12-27T10:00:00+01:00" })]).upserts;
  assert.notEqual(a[0].id, a[1].id);
  assert.ok(a[0].id.endsWith("_2026-12-20"));
  const single = plan([ev()]).upserts[0].id;
  assert.ok(a[0].id.startsWith(single));
});

const same = (id, o = {}) => ({
  id, people: ["N"], manual: false, deleted: false, deletedBy: "", title: "Zahnarzt",
  subject: "Nino: Zahnarzt", start: "2026-12-20T09:00:00.000Z", end: "2026-12-20T10:00:00.000Z",
  allDay: false, location: "Praxis", invitedBy: "C", ...o,
});
test("Termine ausserhalb des Fensters werden nicht gelöscht", () => {
  const r = plan([], [
    { id: "past", people: [], deleted: false, start: "2026-11-01T09:00:00.000Z" },
    { id: "far", people: [], deleted: false, start: "2028-01-01T09:00:00.000Z" },
    { id: "in", people: [], deleted: false, start: "2026-12-20T09:00:00.000Z" },
  ]);
  assert.deepEqual(r.deletes, ["in"]);
});
test("unveränderter Termin: kein Upsert; geänderte Zeit: Upsert", () => {
  const id = plan([ev()]).upserts[0].id;
  assert.equal(plan([ev()], [same(id)]).upserts.length, 0);
  const r = plan([ev({ start: "2026-12-20T11:00:00+01:00" })], [same(id)]);
  assert.equal(r.upserts.length, 1);
  assert.ok(r.upserts[0].updateMask.includes("start"));
});
test("unverändert mit manuellen people: kein Upsert trotz anderer people", () => {
  const id = plan([ev()]).upserts[0].id;
  assert.equal(plan([ev()], [same(id, { manual: true, people: ["S"] })]).upserts.length, 0);
  assert.equal(plan([ev()], [same(id, { people: ["S"] })]).upserts.length, 1);
});
test("deleted:false nur für nicht gelöschte oder vom Skript gelöschte", () => {
  const id = plan([ev()]).upserts[0].id;
  const back = plan([ev()], [same(id, { deleted: true, deletedBy: "script" })]).upserts[0];
  assert.equal(back.fields.deleted, false);
  assert.equal(back.fields.deletedBy, null);
  const user = plan([ev()], [same(id, { deleted: true, deletedBy: "user" })]);
  assert.equal(user.upserts.length, 0);
  const legacy = plan([ev()], [same(id, { deleted: true, deletedBy: "" })]);
  assert.equal(legacy.upserts.length, 0);
});
test("leerer Kalender bei >3 Docs im Fenster: keine Löschungen", () => {
  const docs = [1, 2, 3, 4].map((i) => ({ id: "d" + i, people: [], deleted: false, start: "2026-12-20T09:00:00.000Z" }));
  const r = plan([], docs);
  assert.deepEqual(r.deletes, []);
  assert.equal(r.skippedDeletes, true);
  assert.deepEqual(plan([], docs.slice(0, 3)).deletes, ["d1", "d2", "d3"]);
});

test("toFirestoreFields", () => {
  const f = j(ctx.toFirestoreFields({
    s: "x", b: true, n: 3, nul: null, u: undefined, t: ts("2026-12-20T10:00:00+01:00"), a: ["N", "M"], e: [],
  }));
  assert.deepEqual(f, {
    s: { stringValue: "x" }, b: { booleanValue: true }, n: { integerValue: "3" }, nul: { nullValue: null },
    t: { timestampValue: "2026-12-20T09:00:00.000Z" },
    a: { arrayValue: { values: [{ stringValue: "N" }, { stringValue: "M" }] } },
    e: { arrayValue: {} },
  });
});
test("mapInvitedBy", () => {
  assert.equal(ctx.mapInvitedBy("a@b.ch", { "a@b.ch": "C" }), "C");
  assert.equal(ctx.mapInvitedBy("A@B.ch", { "a@b.ch": "C" }), "C");
  assert.equal(ctx.mapInvitedBy("q@b.ch", {}), "q@b.ch");
  assert.equal(ctx.mapInvitedBy("", {}), "");
});

// ---- I/O-Schicht mit Attrappen (Quote, Zeitfenster, Ganztägig) ----
function gasEnv({ events = [], rows = [], scriptTz = "Europe/Zurich", lockFree = true, props = {} } = {}) {
  const calls = { fetch: [], getEvents: null, triggers: [], lock: [], stored: {}, logs: [] };
  const fmt = (d, tz, f) => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit",
      day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZoneName: "longOffset" }).formatToParts(d).map((x) => [x.type, x.value]));
    const off = (parts.timeZoneName.replace("GMT", "") || "+00:00");
    if (f === "yyyy-MM-dd") return `${parts.year}-${parts.month}-${parts.day}`;
    if (f === "XXX") return off;
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${off}`;
  };
  const env = {
    console,
    Utilities: { formatDate: fmt, getUuid: () => "12345678-1234-1234-1234-123456789abc" },
    Session: { getScriptTimeZone: () => scriptTz },
    PropertiesService: { getScriptProperties: () => ({
      getProperties: () => ({ FB_API_KEY: "k", FB_PROJECT: "p", FB_EMAIL: "e", FB_PASSWORD: "w", ...props }),
      getProperty: (k) => props[k] ?? null,
      setProperty: (k, v) => { calls.stored[k] = v; },
    }) },
    ContentService: { MimeType: { JSON: "JSON" }, createTextOutput: (txt) => ({ txt, setMimeType(m) { this.mime = m; return this; } }) },
    Logger: { log: (m) => calls.logs.push(m) },
    CalendarApp: { getDefaultCalendar: () => ({ getEvents: (a, b) => { calls.getEvents = [a, b]; return events; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => { calls.lock.push("try"); return lockFree; }, releaseLock: () => calls.lock.push("release") }) },
    ScriptApp: {
      getProjectTriggers: () => [],
      newTrigger: (fn) => ({ timeBased: () => ({ everyMinutes: (n) => ({ create: () => calls.triggers.push([fn, n]) }) }) }),
    },
    UrlFetchApp: {
      fetch: (url, o) => {
        calls.fetch.push({ url, o });
        const body = url.includes("signInWithPassword") ? { idToken: "t" } : url.endsWith(":runQuery") ? rows : {};
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify(body) };
      },
    },
  };
  const c = vm.createContext(env);
  vm.runInContext(src, c);
  return { c, calls };
}
const gcalEv = (o) => ({
  getId: () => "u1@google.com", isRecurringEvent: () => false, getTitle: () => "Familie: Ferien", getLocation: () => "",
  getCreators: () => ["c@x.ch"], isAllDayEvent: () => false, getStartTime: () => new Date("2026-12-20T09:00:00Z"),
  getEndTime: () => new Date("2026-12-20T10:00:00Z"), ...o,
});

test("setup: Trigger alle 15 Minuten", () => {
  const { c, calls } = gasEnv();
  c.setup();
  assert.deepEqual(calls.triggers, [["syncInvites", 15]]);
});

test("Ganztägig: Zürcher Mitternacht mit Offset, Ende exklusiv (Winter und Sommer)", () => {
  const winter = gcalEv({ isAllDayEvent: () => true, getAllDayStartDate: () => new Date("2026-12-17T23:00:00Z"), getAllDayEndDate: () => new Date("2026-12-19T23:00:00Z") });
  const summer = gcalEv({ getId: () => "u2", isAllDayEvent: () => true, getAllDayStartDate: () => new Date("2027-07-14T22:00:00Z"), getAllDayEndDate: () => new Date("2027-07-15T22:00:00Z") });
  const { c } = gasEnv({ events: [winter, summer] });
  const out = j(c.readCalendarEvents_(new Date(), new Date()));
  assert.equal(out[0].start, "2026-12-18T00:00:00+01:00");
  assert.equal(out[0].end, "2026-12-20T00:00:00+01:00");
  assert.equal(out[0].allDay, true);
  assert.equal(out[1].start, "2027-07-15T00:00:00+02:00");
  assert.equal(out[1].end, "2027-07-16T00:00:00+02:00");
  // Zeitzonen-Wechsel (31.10.2027, 2 Uhr): Mitternacht des 31.10. ist noch Sommerzeit, die des 1.11. Winterzeit
  const sw = gcalEv({ getId: () => "u3", isAllDayEvent: () => true, getAllDayStartDate: () => new Date("2027-10-30T22:00:00Z"), getAllDayEndDate: () => new Date("2027-11-01T23:00:00Z") });
  const o2 = j(gasEnv({ events: [sw] }).c.readCalendarEvents_(new Date(), new Date()));
  assert.equal(o2[0].start, "2027-10-31T00:00:00+02:00");
  assert.equal(o2[0].end, "2027-11-02T00:00:00+01:00");
});

test("Ganztägig: Konto in anderer Zeitzone (Mitternacht New York) bleibt am selben Kalendertag", () => {
  const e = gcalEv({ isAllDayEvent: () => true, getAllDayStartDate: () => new Date("2026-12-18T05:00:00Z"), getAllDayEndDate: () => new Date("2026-12-19T05:00:00Z") });
  const out = j(gasEnv({ events: [e], scriptTz: "America/New_York" }).c.readCalendarEvents_(new Date(), new Date()));
  assert.equal(out[0].start, "2026-12-18T00:00:00+01:00");
  assert.equal(out[0].end, "2026-12-19T00:00:00+01:00");
});

test("Terminiert: ISO in Europe/Zurich", () => {
  const out = j(gasEnv({ events: [gcalEv()] }).c.readCalendarEvents_(new Date(), new Date()));
  assert.equal(out[0].start, "2026-12-20T10:00:00+01:00");
  assert.equal(out[0].allDay, false);
});

test("syncInvites: Fenster gestern bis +120 Tage, Abfrage nur im Fenster, Quelle im Code gefiltert", () => {
  const now = new Date();
  const doc = (id, source) => ({ document: { name: `projects/p/databases/(default)/documents/events/${id}`, fields: {
    source: { stringValue: source }, start: { timestampValue: new Date(now.getTime() + 864e5).toISOString() }, title: { stringValue: "x" } } } });
  const { c, calls } = gasEnv({ rows: [doc("a", "invite"), doc("b", "app"), {}] });
  const existing = c.fetchExistingInvites_("p", "t", new Date(now.getTime() - 864e5), new Date(now.getTime() + 120 * 864e5));
  assert.deepEqual(j(existing).map((d) => d.id), ["a"]);   // «app» ausgefiltert
  const q = JSON.parse(calls.fetch.find((x) => x.url.endsWith(":runQuery")).o.payload).structuredQuery;
  const f0 = q.where.fieldFilter;
  assert.deepEqual([f0.field.fieldPath, f0.op], ["end", "GREATER_THAN_OR_EQUAL"]);   // laufende Termine eingeschlossen
  assert.ok(!JSON.stringify(q).includes('"source"'));   // kein Filter auf «source» (nur ein Feld im Bereich)

  const run = gasEnv();
  const t0 = Date.now();
  run.c.syncInvites();
  const [from, to] = run.calls.getEvents;
  assert.ok(Math.abs((t0 - from.getTime()) - 864e5) < 5000, "von = jetzt - 1 Tag");
  assert.ok(Math.abs((to.getTime() - t0) - 120 * 864e5) < 5000, "bis = jetzt + 120 Tage");
  const body = JSON.parse(run.calls.fetch.find((x) => x.url.endsWith(":runQuery")).o.payload).structuredQuery.where.fieldFilter;
  assert.equal(new Date(body.value.timestampValue).getTime(), from.getTime());
});

test("planSync: Termin ausserhalb des Fensters wird nie gelöscht, im Fenster verschwundener schon", () => {
  const old = { id: "x1", people: ["N"], start: "2026-12-10T10:00:00Z", end: "2026-12-10T11:00:00Z", deleted: false };
  const far = { id: "x2", people: ["N"], start: "2027-06-10T10:00:00Z", end: "2027-06-10T11:00:00Z", deleted: false };
  const inside = { id: "x3", people: ["N"], start: "2026-12-30T10:00:00Z", end: "2026-12-30T11:00:00Z", deleted: false };
  const win = { from: "2026-12-17T08:00:00.000Z", to: "2027-04-17T08:00:00.000Z" };
  const r = plan([ev()], [old, far, inside], win);
  assert.deepEqual(r.deletes, ["x3"]);
});

test("Dokument mit start nach dem Fenster (> to) wird aus der Abfrage im Code verworfen", () => {
  const now = new Date();
  const mk = (id, off) => ({ document: { name: `x/events/${id}`, fields: { source: { stringValue: "invite" },
    start: { timestampValue: new Date(now.getTime() + off * 864e5).toISOString() }, end: { timestampValue: new Date(now.getTime() + off * 864e5 + 36e5).toISOString() } } } });
  const { c } = gasEnv({ rows: [mk("in", 5), mk("beyond", 200), mk("running", -3)] });
  const r = j(c.fetchExistingInvites_("p", "t", new Date(now.getTime() - 864e5), new Date(now.getTime() + 120 * 864e5)));
  assert.deepEqual(r.map((d) => d.id).sort(), ["in", "running"]);
});

test("laufender Termin (vor 3 Tagen begonnen, manuell zugewiesen): keine Neuanlage, keine Personen-Änderung, kein erneutes Fragen", () => {
  const start = "2026-12-15T00:00:00+01:00", end = "2026-12-22T00:00:00+01:00";
  const calEv = ev({ allDay: true, start, end, subject: "Ferien" });
  const id = "gcal_" + ctx.hashUid(calEv.uid);
  const old = { id, people: ["S"], manual: true, deleted: false, deletedBy: "", start, end, title: "Ferien", subject: "Ferien",
    allDay: true, location: "Praxis", invitedBy: "C" };
  const r = plan([calEv], [old]);                          // Fenster beginnt erst am 17.
  assert.deepEqual(r.upserts, []);                         // unverändert: nichts schreiben
  assert.deepEqual(r.deletes, []);
  // Änderung am Titel: Upsert ohne people/prompted/manual
  const r2 = plan([{ ...calEv, subject: "Ferien neu" }], [old]);
  assert.equal(r2.upserts.length, 1);
  assert.ok(!r2.upserts[0].updateMask.includes("people") && !r2.upserts[0].updateMask.includes("prompted") && !r2.upserts[0].updateMask.includes("manual"));
  // von der App gelöscht: bleibt gelöscht
  assert.deepEqual(plan([calEv], [{ ...old, deleted: true, deletedBy: "app" }]).upserts, []);
});

test("titleManual: Titel wird nie überschrieben, übrige Felder schon", () => {
  const calEv = ev({ subject: "Nino: Zahnarzt neu" });
  const id = "gcal_" + ctx.hashUid(calEv.uid);
  const old = { id, people: ["N"], manual: false, titleManual: true, deleted: false, deletedBy: "",
    start: "2026-12-20T10:00:00+01:00", end: "2026-12-20T11:00:00+01:00", title: "Mein Titel", subject: "Nino: Zahnarzt",
    allDay: false, location: "Praxis", invitedBy: "C" };
  const r = plan([calEv], [old]);
  assert.equal(r.upserts.length, 1);                       // Betreff hat sich geändert
  assert.ok(!r.upserts[0].updateMask.includes("title") && !("title" in r.upserts[0].fields));
  assert.ok(r.upserts[0].updateMask.includes("subject"));
  // neue Zeit wird weiter übernommen
  const r2 = plan([ev({ start: "2026-12-20T12:00:00+01:00", end: "2026-12-20T13:00:00+01:00" })], [old]);
  assert.ok(r2.upserts[0].updateMask.includes("start") && !r2.upserts[0].updateMask.includes("title"));
  // nur Titeldifferenz (Betreff unverändert): keine Änderung
  assert.deepEqual(plan([ev()], [old]).upserts, []);
  // ohne titleManual wird der Titel aktualisiert
  const r3 = plan([calEv], [{ ...old, titleManual: false }]);
  assert.ok(r3.upserts[0].updateMask.includes("title") && r3.upserts[0].fields.title === "Zahnarzt neu");
});

test("fetchExistingInvites_ liest titleManual", () => {
  const now = new Date();
  const row = { document: { name: "x/events/a", fields: { source: { stringValue: "invite" }, titleManual: { booleanValue: true },
    start: { timestampValue: new Date(now.getTime() + 864e5).toISOString() }, end: { timestampValue: new Date(now.getTime() + 864e5 + 36e5).toISOString() } } } };
  const { c } = gasEnv({ rows: [row] });
  const r = j(c.fetchExistingInvites_("p", "t", new Date(now.getTime() - 864e5), new Date(now.getTime() + 120 * 864e5)));
  assert.equal(r[0].titleManual, true);
});

// ---- Knopf «Termine abholen»: doGet, Sperre, Schlüssel ----
const out = (r) => ({ mime: r.mime, body: JSON.parse(r.txt) });

test("doGet: ohne SYNC_KEY oder mit falschem Schlüssel verboten, nichts wird abgeholt", () => {
  for (const [props, e] of [[{}, { parameter: { key: "x" } }], [{ SYNC_KEY: "geheim" }, { parameter: {} }],
    [{ SYNC_KEY: "geheim" }, { parameter: { key: "falsch" } }], [{ SYNC_KEY: "geheim" }, undefined], [{}, { parameter: {} }]]) {
    const { c, calls } = gasEnv({ props });
    const r = out(c.doGet(e));
    assert.deepEqual(r.body, { ok: false, error: "forbidden" });
    assert.equal(r.mime, "JSON");
    assert.equal(calls.fetch.length, 0);
    assert.deepEqual(calls.lock, []);
  }
});

test("doGet: richtiger Schlüssel → Abgleich mit Sperre, ok mit Zeitstempel", () => {
  const { c, calls } = gasEnv({ props: { SYNC_KEY: "geheim" } });
  const r = out(c.doGet({ parameter: { key: "geheim" } }));
  assert.equal(r.body.ok, true);
  assert.ok(!Number.isNaN(Date.parse(r.body.at)));
  assert.deepEqual(calls.lock, ["try", "release"]);
  assert.ok(calls.fetch.some((f) => f.url.includes("signInWithPassword")));
});

test("doGet: Sperre belegt → busy, kein Abgleich, keine Freigabe", () => {
  const { c, calls } = gasEnv({ props: { SYNC_KEY: "geheim" }, lockFree: false });
  assert.deepEqual(out(c.doGet({ parameter: { key: "geheim" } })).body, { ok: true, busy: true });
  assert.equal(calls.fetch.length, 0);
  assert.deepEqual(calls.lock, ["try"]);
});

test("doGet: Fehler im Abgleich → ok:false mit Meldung, Sperre wird freigegeben", () => {
  const { c, calls } = gasEnv({ props: { SYNC_KEY: "geheim" } });
  c.UrlFetchApp.fetch = () => ({ getResponseCode: () => 400, getContentText: () => "kaputt" });
  const r = out(c.doGet({ parameter: { key: "geheim" } })).body;
  assert.equal(r.ok, false);
  assert.match(r.error, /Anmeldung fehlgeschlagen/);
  assert.deepEqual(calls.lock, ["try", "release"]);
});

test("syncInvites (Trigger) nimmt dieselbe Sperre; belegt → übersprungen", () => {
  const a = gasEnv();
  a.c.syncInvites();
  assert.deepEqual(a.calls.lock, ["try", "release"]);
  assert.ok(a.calls.fetch.length > 0);
  const b = gasEnv({ lockFree: false });
  b.c.syncInvites();
  assert.equal(b.calls.fetch.length, 0);
  assert.deepEqual(b.calls.lock, ["try"]);
});

test("createSyncKey: 32 Zeichen ohne Bindestriche, als SYNC_KEY gespeichert, Hinweis im Protokoll", () => {
  const { c, calls } = gasEnv();
  const key = c.createSyncKey();
  assert.match(key, /^[0-9a-f]{32}$/);
  assert.equal(calls.stored.SYNC_KEY, key);
  assert.ok(calls.logs[0].includes("?key=" + key));
  assert.ok(calls.logs[0].includes("Schlüssel gespeichert. Link für die App:"));
});
