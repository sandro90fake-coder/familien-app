// Service Worker: App-Hülle offline, Firebase-SDK zwischenspeichern, Datenabfragen nie.
const CACHE = "familie-v4";
const SHELL = [
  "index.html",
  "css/app.css",
  "manifest.webmanifest",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "js/config.js",
  "js/firebase.js",
  "js/logic/chests.js",
  "js/logic/dates.js",
  "js/logic/image.js",
  "js/logic/photos.js",
  "js/logic/recurrence.js",
  "js/logic/schedule.js",
  "js/logic/sync.js",
  "js/logic/today.js",
  "js/main.js",
  "js/store.js",
  "js/ui/chest.js",
  "js/ui/dom.js",
  "js/ui/fmt.js",
  "js/ui/hold.js",
  "js/ui/kid-icons.js",
  "js/ui/kid.js",
  "js/ui/new-event.js",
  "js/ui/popup.js",
  "js/ui/shell.js",
  "js/ui/sync-button.js",
  "js/ui/toast.js",
  "js/ui/views/einkauf.js",
  "js/ui/views/familie.js",
  "js/ui/views/heute.js",
  "js/ui/views/kinder.js",
  "js/ui/views/ohne-person.js",
  "js/ui/views/plan.js",
  "js/ui/views/schatz.js",
  "js/ui/views/termin.js",
  "js/ui/views/todos.js",
  "js/ui/views/truhen.js",
  "js/ui/views/woche.js",
];

// Firebase-SDK (von js/firebase.js per import() geladen): schon bei der Installation holen,
// damit auch der erste Start ohne Netz klappt. Jede Adresse einzeln: Fehler brechen die Installation nicht ab.
const FIREBASE = "https://www.gstatic.com/firebasejs/11.0.1";
const SDK = [`${FIREBASE}/firebase-app.js`, `${FIREBASE}/firebase-auth.js`, `${FIREBASE}/firebase-firestore.js`];

const precacheSdk = (c) => Promise.all(SDK.map(async (url) => {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(new Request(url, { mode: "cors" }), { signal: ctrl.signal });
    if (res.ok) await c.put(url, res);
  } catch (err) { /* gstatic nicht erreichbar: wird beim ersten Online-Start nachgeholt */ }
  finally { clearTimeout(timer); }
}));

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(SHELL).then(() => precacheSdk(c)))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Kopie sofort ziehen (der Rumpf wird sonst vorher verbraucht), dann speichern
const put = (req, res) => {
  if (!res || !res.ok) return Promise.resolve(res);
  const copy = res.clone();
  return caches.open(CACHE).then((c) => c.put(req, copy)).then(() => res, () => res);
};

const TIMEOUT_MS = 4000;

// Netz zuerst (am Browser-Cache vorbei). Ist eine Kopie gespeichert, gilt sie bei Fehler
// oder wenn das Netz länger als TIMEOUT_MS braucht; ohne Kopie wartet die Anfrage aufs Netz.
const networkFirst = async (e, req, key = req) => {
  const cached = await caches.match(key, { ignoreSearch: true });
  const ctrl = new AbortController();
  const timer = cached ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
  try {
    const res = await fetch(req, { cache: "no-cache", signal: ctrl.signal });
    clearTimeout(timer);
    if (res.ok) e.waitUntil(put(key, res));
    return res;
  } catch (err) {
    clearTimeout(timer);
    if (cached) return cached;
    throw err;
  }
};

// Cache zuerst, sonst Netz und speichern
const cacheFirst = (e, req) =>
  caches.match(req).then((r) => r || fetch(req).then((res) => { if (res.ok) e.waitUntil(put(req, res)); return res; }));

const DATA_HOSTS = ["firestore.googleapis.com", "identitytoolkit.googleapis.com", "securetoken.googleapis.com"];

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Datenabfragen (Firestore, Anmeldung) nie anfassen; alles andere von googleapis.com auch nicht, ausser Schriften
  if (DATA_HOSTS.includes(url.hostname)) return;
  if (url.hostname.endsWith("googleapis.com") && url.hostname !== "fonts.googleapis.com") return;

  // Seitenaufrufe: Netz zuerst, sonst gespeicherte Startseite
  if (req.mode === "navigate") {
    e.respondWith(
      networkFirst(e, req, "index.html")
        .catch(() => caches.match("index.html", { ignoreSearch: true }).then((r) => r || caches.match("./")))
    );
    return;
  }

  // Firebase-SDK und Schriften: Cache zuerst
  if ((url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/")) ||
      url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith(cacheFirst(e, req));
    return;
  }

  // Eigene Dateien: Netz zuerst, damit immer eine einheitliche Version geladen wird
  if (url.origin === self.location.origin) e.respondWith(networkFirst(e, req));
});
