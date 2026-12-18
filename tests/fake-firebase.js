// In-Memory-Attrappe für js/firebase.js (nur Tests).
const cols = {};
const listeners = {};
let user = null;
let online = true;
let fromCache = false;
const WARM = !!window.__FAMILY_FB_FAKE_WARM__;   // Warmstart: erster Snapshot aus dem Zwischenspeicher, später nur Metadaten
const authCbs = new Set();
let counter = 0;

const col = (name) => (cols[name] ||= new Map());
const clone = (v) => (v instanceof Date ? new Date(v) : v && typeof v === "object" ? (Array.isArray(v) ? v.map(clone) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)]))) : v);
const isPlain = (v) => v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date);
/** Wie Firestore: Unterobjekte werden zusammengeführt, Arrays und Werte ersetzt. */
const deepMerge = (a, b) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = isPlain(v) && isPlain(out[k]) ? deepMerge(out[k], v) : v;
  return out;
};

// Vergleichswert: Datum / ISO-Zeitstempel → Millisekunden, sonst unverändert (z. B. «2026-12-04»)
const norm = (v) => {
  if (v instanceof Date) return v.getTime();
  if (v && typeof v.toDate === "function") return v.toDate().getTime();
  if (typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v)) return Date.parse(v);
  return v;
};
const OPS = { ">=": (a, b) => a >= b, ">": (a, b) => a > b, "<=": (a, b) => a <= b, "<": (a, b) => a < b, "==": (a, b) => a === b };

function snapshot(name, opts = {}) {
  let rows = [...col(name)].map(([id, d]) => ({ ...clone(d), id }));
  for (const [f, op, val] of opts.where || []) {
    rows = rows.filter((r) => r[f] != null && OPS[op](norm(r[f]), norm(val)));   // fehlendes Feld: nicht im Ergebnis
  }
  if (opts.orderBy) {
    const [f, dir] = opts.orderBy;
    rows = rows.filter((r) => r[f] != null).sort((a, b) => {
      const x = norm(a[f]), y = norm(b[f]);
      return (x < y ? -1 : x > y ? 1 : 0) * (dir === "desc" ? -1 : 1);
    });
  }
  if (opts.limit) rows = rows.slice(0, opts.limit);
  return rows;
}
const emit = (name, l, metadataOnly = false, fc = fromCache) => l.cb(snapshot(name, l.opts), { fromCache: fc, metadataOnly });
const notify = (name) => queueMicrotask(() => [...(listeners[name] || [])].forEach((l) => emit(name, l)));

const SEED = window.__FAMILY_FB_FAKE_SEED__ || {};
for (const [name, docs] of Object.entries(SEED)) {
  for (const d of docs) { const { id, ...rest } = d; col(name).set(id ?? `seed${++counter}`, clone(rest)); }
}

function write(name, id, data, opts = {}) {
  const prev = col(name).get(id);
  let next;
  if (prev && opts.mergeFields) next = { ...prev, ...clone(data) };
  else if (prev && opts.merge) next = deepMerge(prev, clone(data));
  else next = clone(data);
  col(name).set(id, next);
  notify(name);
}

export const fb = {
  onAuth(cb) {
    authCbs.add(cb);
    queueMicrotask(() => cb(user));
    return () => authCbs.delete(cb);
  },
  async signIn(email, password) {
    if (password === "falsch") throw Object.assign(new Error("invalid"), { code: "auth/invalid-credential" });
    user = { email, uid: "fake" };
    authCbs.forEach((cb) => cb(user));
    return { user };
  },
  async signOut() { user = null; authCbs.forEach((cb) => cb(null)); },
  listen(name, cb, onError, opts = {}) {
    const l = { cb, onError, opts };
    (listeners[name] ||= new Set()).add(l);
    queueMicrotask(() => {
      if (!listeners[name].has(l)) return;
      emit(name, l, false, WARM || fromCache);
      if (WARM) setTimeout(() => { if (listeners[name].has(l)) emit(name, l, true, false); }, 400);   // Server antwortet, Dokumente unverändert
    });
    return () => listeners[name].delete(l);
  },
  async set(name, id, data, opts = {}) { write(name, id, data, opts); },
  async batch(ops) {
    for (const o of ops) {
      if (o.type === "remove") { col(o.col).delete(o.id); notify(o.col); }
      else write(o.col, o.id, o.data, o.opts || {});
    }
  },
  async add(name, data) { const id = `f${++counter}`; write(name, id, data, {}); return id; },
  async remove(name, id) { col(name).delete(id); notify(name); },
  async transaction(fn) {
    if (!online) throw new Error("OFFLINE");
    const pending = [];
    const tx = {
      async get(name, id) { const d = col(name).get(id); return d ? { id, ...clone(d) } : null; },
      set(name, id, data, opts = {}) { pending.push(() => write(name, id, data, opts)); },
      remove(name, id) { pending.push(() => { col(name).delete(id); notify(name); }); },
      update(name, id, patch) { pending.push(() => write(name, id, patch, { merge: true })); },
    };
    const result = await fn(tx);
    pending.forEach((p) => p());
    return result;
  },
  serverTime: () => new Date(),
  isOnline: () => online,
};

window.__fakeFb = {
  ...fb,
  // online-Schalter: löst wie der Browser «online»/«offline» aus
  setOnline(v) { online = !!v; window.dispatchEvent(new Event(online ? "online" : "offline")); },
  // Listener-Fehler (z. B. "permission-denied", "resource-exhausted") an alle Abonnenten einer Collection
  failListen(name, code) { [...(listeners[name] || [])].forEach((l) => l.onError && l.onError({ code, message: code })); },
  // Antworten kommen nur aus dem lokalen Zwischenspeicher
  setFromCache(v) { fromCache = !!v; Object.keys(listeners).forEach((n) => [...listeners[n]].forEach((l) => emit(n, l, true))); },
  cols, snapshot,
};
