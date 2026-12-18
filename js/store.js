import { fb } from "./firebase.js";
import { addDays, dayKey } from "./logic/dates.js";
import { KIDS } from "./config.js";
import { kidData } from "./logic/chests.js";
import { setPhotos } from "./logic/photos.js";

const ME_KEY = "familie.me";
const COLLECTIONS = { events: "events", schedules: "schedules", shopping: "shopping", todos: "todos", done: "todoDone", redemptions: "redemptions" };

/** Zeitfenster der Abfragen (Lesequote): Termine bis 30 Tage zurück, Erledigt-Einträge 14 Tage, letzte 50 Einlösungen. */
export function listenWindows(now = new Date()) {
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return {
    events: { where: [["end", ">=", addDays(d0, -30)]] },
    todoDone: { where: [["date", ">=", dayKey(addDays(d0, -14))]] },
    redemptions: { orderBy: ["at", "desc"], limit: 50 },
  };
}

const readMe = () => { try { return localStorage.getItem(ME_KEY); } catch { return null; } };

/** Transaktion ausführen; jeder Netzwerkfehler wird zu Error("OFFLINE"). */
async function tx(fn) {
  if (!fb.isOnline()) throw new Error("OFFLINE");   // sofortige Rückmeldung
  try { return await fb.transaction(fn); }
  catch (e) {
    const code = e && e.code;
    if (e && e.message === "OFFLINE") throw e;
    if (code === "unavailable" || code === "deadline-exceeded" || /offline/i.test(e && e.message || "")) throw new Error("OFFLINE");
    throw e;
  }
}
const busy = new Set();
if (typeof window !== "undefined") {
  window.addEventListener("online", () => store._refreshOffline());
  window.addEventListener("offline", () => store._refreshOffline());
}

export const store = {
  state: { events: [], schedules: [], shopping: [], todos: [], done: [], kids: {}, people: {}, config: {}, redemptions: [], me: readMe(),
    error: null, offline: false },
  _subs: new Set(),
  _unsubs: [],
  _cache: {},          // Collection → letzter Snapshot kam nur aus dem Zwischenspeicher
  _cacheStale: false,
  _windowKey: null,

  subscribe(fn) { this._subs.add(fn); return () => this._subs.delete(fn); },
  _emit() { this._subs.forEach((fn) => fn(this.state)); },

  /** Nach Login aufrufen: abonniert alle Collections (mit begrenztem Zeitfenster). */
  start() {
    this.stop();
    this._windowKey = dayKey(new Date());
    this.state.error = null;
    const win = listenWindows();
    const onErr = (name) => (e) => this._onListenError(name, e);
    for (const [key, name] of Object.entries(COLLECTIONS)) {
      this._unsubs.push(fb.listen(name, (docs, meta) => {
        if (meta && meta.metadataOnly) { this._markCache(name, meta.fromCache); return; }   // nur Flag, kein Neuzeichnen
        this.state[key] = docs;
        this._markCache(name, meta && meta.fromCache);
        this._emit();
      }, onErr(name), win[name]));
    }
    this._unsubs.push(fb.listen("kids", (docs, meta) => {
      if (meta && meta.metadataOnly) { this._markCache("kids", meta.fromCache); return; }
      this.state.kids = Object.fromEntries(docs.map((d) => [d.id, d]));
      this._markCache("kids", meta && meta.fromCache);
      this._emit();
    }, onErr("kids")));
    // people: winzige Collection (4 Dokumente) – ganz abonnieren
    this._unsubs.push(fb.listen("people", (docs, meta) => {
      if (meta && meta.metadataOnly) { this._markCache("people", meta.fromCache); return; }
      setPhotos(docs);
      this.state.people = Object.fromEntries(docs.map((d) => [d.id, d]));
      this._markCache("people", meta && meta.fromCache);
      this._emit();
    }, onErr("people")));
    // config: winzige Collection (Dokument «sync» mit dem Link für «Termine abholen»)
    this._unsubs.push(fb.listen("config", (docs, meta) => {
      if (meta && meta.metadataOnly) { this._markCache("config", meta.fromCache); return; }
      this.state.config = Object.fromEntries(docs.map((d) => [d.id, d]));
      this._markCache("config", meta && meta.fromCache);
      this._emit();
    }, onErr("config")));
  },
  stop() { this._unsubs.forEach((u) => u()); this._unsubs = []; this._cache = {}; clearTimeout(this._cacheTimer); this._cacheStale = false; setPhotos([]); this.state.people = {}; this.state.config = {}; },

  /** Nach Mitternacht / Rückkehr in die App: Abfragefenster neu setzen, falls der Tag gewechselt hat. */
  rollWindow() {
    if (this._unsubs.length && this._windowKey !== dayKey(new Date())) this.start();
  },

  _onListenError(name, e) {
    const code = e && e.code;
    if (code === "permission-denied" || code === "unauthenticated") this.state.error = "denied";
    else if (code === "resource-exhausted") this.state.error = "quota";
    else console.warn("listen", name, e);
    this._emit();
  },
  _markCache(name, fromCache) {
    this._cache[name] = !!fromCache;
    clearTimeout(this._cacheTimer);
    if (!Object.values(this._cache).some(Boolean)) { this._cacheStale = false; this._refreshOffline(); return; }
    // Kurz nach dem Start kommt der erste Snapshot oft aus dem Zwischenspeicher: erst nach 3 s als «offline» zeigen
    this._cacheTimer = setTimeout(() => { this._cacheStale = true; this._refreshOffline(); }, 3000);
  },
  _refreshOffline() {
    const off = this._cacheStale || !fb.isOnline();
    if (off !== this.state.offline) { this.state.offline = off; this._emit(); }
  },

  setMe(key) {
    this.state.me = key;
    try { key ? localStorage.setItem(ME_KEY, key) : localStorage.removeItem(ME_KEY); } catch {}
    this._emit();
  },

  // ---- Schreibfunktionen ----
  addShopping(name) {
    return fb.add("shopping", { name, done: false, by: this.state.me, createdAt: fb.serverTime() });
  },
  toggleShopping(id) {
    const it = this.state.shopping.find((s) => s.id === id);
    return fb.set("shopping", id, { done: !(it && it.done), updatedAt: fb.serverTime() }, { merge: true });
  },
  /** Entfernt alle erledigten Artikel («Im Korb leeren»). */
  clearBasket() {
    return Promise.all(this.state.shopping.filter((s) => s.done).map((s) => fb.remove("shopping", s.id)));
  },
  saveEvent(id, patch) {
    return fb.set("events", id, { ...patch, updatedAt: fb.serverTime() }, { merge: true });
  },
  /** Neuer Termin aus der App; Ganztägig: end = Mitternacht des Folgetags (exklusiv). */
  addEvent(data) {
    return fb.add("events", { allDay: false, ...data, source: "app", manual: true, prompted: true, deleted: false,
      createdAt: fb.serverTime(), updatedAt: fb.serverTime() });
  },
  assignEvent(id, people) {
    return fb.set("events", id, { people, manual: true, prompted: true, updatedAt: fb.serverTime() }, { merge: true });
  },
  saveTodo(todo) {
    const { id, ...data } = todo;
    // mergeFields: `repeat` wird ganz ersetzt (sonst bleiben alte weekdays/dayOfMonth im Dokument)
    if (id) return fb.set("todos", id, data, { mergeFields: true }).then(() => id);
    return fb.add("todos", data);
  },
  /** Mit Sternen (M/N, stars > 0): Eintrag und kids/{person}.stars in einer Transaktion; sonst ein atomarer Schreibzugriff.
   *  Einmalige To-dos (repeat none) werden mit dem Erledigt-Eintrag archiviert (completedDate) und beim Abhaken zurückgeholt. */
  toggleTodo(todo, dateKey, person) {
    // ["ALL"]-To-dos gelten für alle Spalten gemeinsam: ein einziger Eintrag mit Person "ALL".
    if ((todo.people || []).includes("ALL")) person = "ALL";
    const id = `${todo.id}_${dateKey}_${person}`;
    const stars = todo.stars || 0;
    const prev = this.state.done.find((d) => d.id === id);
    const real = this.state.todos.find((t) => t.id === todo.id);
    const once = !!real && ((real.repeat && real.repeat.type) || "none") === "none";
    const archivePatch = (ticking) => {
      if (!once) return null;
      if (!ticking) return { archived: false, completedDate: null };
      const need = (real.people || []).includes("ALL") ? ["ALL"] : (real.people || []).length ? real.people : [person];
      const doneBy = new Set(this.state.done.filter((d) => d.todoId === todo.id).map((d) => d.person));
      doneBy.add(person);
      return need.every((p) => doneBy.has(p)) ? { archived: true, completedDate: dateKey } : null;
    };
    const patch = archivePatch(!prev);
    if (KIDS.includes(person) && (stars > 0 || (prev && prev.stars > 0))) {
      if (busy.has(id)) return Promise.resolve();   // Doppeltipp: nur eine Aktion gleichzeitig
      busy.add(id);
      return tx(async (t) => {
        const rec = await t.get("todoDone", id);
        const kid = await t.get("kids", person);
        const have = (kid && kid.stars) || 0;
        const p = rec ? archivePatch(false) : patch;
        if (rec) {
          t.remove("todoDone", id);
          t.set("kids", person, { stars: Math.max(0, have - (rec.stars ?? stars)) }, { merge: true });
        } else {
          t.set("todoDone", id, { todoId: todo.id, date: dateKey, person, stars });
          t.set("kids", person, { stars: have + stars }, { merge: true });
        }
        if (p) t.set("todos", todo.id, p, { merge: true });
      }).finally(() => busy.delete(id));
    }
    const ops = [];
    if (prev) ops.push({ type: "remove", col: "todoDone", id });
    else ops.push({ type: "set", col: "todoDone", id, data: { todoId: todo.id, date: dateKey, person, stars } });
    if (patch) ops.push({ type: "set", col: "todos", id: todo.id, data: patch, opts: { merge: true } });
    return fb.batch(ops);
  },
  saveSchedule(plan) {
    const { id, ...data } = plan;
    if (id) return fb.set("schedules", id, data, { merge: false }).then(() => id);
    return fb.add("schedules", data);
  },
  /** Personenfoto speichern (dataUrl) oder entfernen (null). OFFLINE als Error. */
  savePhoto(key, dataUrl) {
    if (!fb.isOnline()) return Promise.reject(new Error("OFFLINE"));
    return fb.set("people", key, { photo: dataUrl || null, updatedAt: fb.serverTime() }, { merge: true });
  },
  /** Link für «Termine abholen» speichern oder (null) entfernen. OFFLINE als Error. */
  saveSyncUrl(url) {
    if (!fb.isOnline()) return Promise.reject(new Error("OFFLINE"));
    return fb.set("config", "sync", { url: url || null, updatedAt: fb.serverTime() }, { merge: true });
  },
  saveKid(kid, patch) { return fb.set("kids", kid, patch, { merge: true }); },
  /** Truhe öffnen: Sterne abziehen und Einlösung festhalten (Transaktion). NOT_ENOUGH / OFFLINE als Error. */
  redeemChest(kid, index) {
    const key = `chest_${kid}_${index}`;
    if (busy.has(key)) return Promise.resolve(null);
    busy.add(key);
    return tx(async (t) => {
      const doc = await t.get("kids", kid);
      const { stars, chests } = kidData(doc, kid);
      const chest = chests[index];
      if (!chest || stars < chest.cost) throw new Error("NOT_ENOUGH");
      t.set("kids", kid, { stars: stars - chest.cost }, { merge: true });
      const rid = `r_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      t.set("redemptions", rid, { kid, chest: index, name: chest.name, content: chest.content,
        cost: chest.cost, at: fb.serverTime(), date: dayKey(new Date()) });
      return chest;
    }).finally(() => busy.delete(key));
  },
};
