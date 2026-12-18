// Einziger Ort, der das Firebase-SDK anfasst. Alle anderen Module nutzen `fb`.
import { FIREBASE_CONFIG } from "./config.js";

const V = "https://www.gstatic.com/firebasejs/11.0.1";

async function createReal() {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(`${V}/firebase-app.js`),
    import(`${V}/firebase-auth.js`),
    import(`${V}/firebase-firestore.js`),
  ]);
  const app = initializeApp(FIREBASE_CONFIG);
  const auth = A.getAuth(app);
  A.setPersistence(auth, A.browserLocalPersistence).catch(() => {});
  const db = F.initializeFirestore(app, {
    localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
  });

  const setOpts = (data, opts) => (opts.mergeFields ? { mergeFields: Object.keys(data) } : opts.merge ? { merge: true } : {});
  const plain = (v) => {
    if (v && typeof v.toDate === "function") return v.toDate();
    if (Array.isArray(v)) return v.map(plain);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
    return v;
  };
  const docOf = (d) => ({ ...plain(d.data({ serverTimestamps: "estimate" })), id: d.id });
  let online = true;
  window.addEventListener("online", () => (online = true));
  window.addEventListener("offline", () => (online = false));
  online = navigator.onLine;

  return {
    onAuth: (cb) => A.onAuthStateChanged(auth, cb),
    signIn: (email, pw) => A.signInWithEmailAndPassword(auth, email, pw),
    signOut: () => A.signOut(auth),
    /** opts: { where: [[Feld, Operator, Wert]], orderBy: [Feld, "asc"|"desc"], limit }.
     *  cb(docs, { fromCache, metadataOnly }); onError(Fehler) bei Rechte-/Quotenproblemen. */
    listen(col, cb, onError, opts = {}) {
      const cons = (opts.where || []).map(([f, op, v]) => F.where(f, op, v));
      if (opts.orderBy) cons.push(F.orderBy(opts.orderBy[0], opts.orderBy[1] || "asc"));
      if (opts.limit) cons.push(F.limit(opts.limit));
      const src = cons.length ? F.query(F.collection(db, col), ...cons) : F.collection(db, col);
      let first = true;
      // includeMetadataChanges: Wechsel «aus dem Zwischenspeicher» → «vom Server» kommt als eigenes Ereignis (ohne zusätzliche Lesezugriffe)
      return F.onSnapshot(src, { includeMetadataChanges: true },
        (snap) => {
          const metadataOnly = !first && snap.docChanges().length === 0;
          first = false;
          cb(snap.docs.map(docOf), { fromCache: !!snap.metadata.fromCache, metadataOnly });
        },
        (e) => { console.warn("listen", col, e); if (onError) onError(e); });
    },
    // opts.merge: tief zusammenführen; opts.mergeFields: nur die Felder von `data` ersetzen (Unterobjekte ganz)
    set: (col, id, data, opts = {}) => F.setDoc(F.doc(db, col, id), data, setOpts(data, opts)),
    /** Mehrere Schreibzugriffe atomar (auch offline): [{ type: "set"|"remove", col, id, data, opts }] */
    batch(ops) {
      const b = F.writeBatch(db);
      for (const o of ops) {
        if (o.type === "remove") b.delete(F.doc(db, o.col, o.id));
        else b.set(F.doc(db, o.col, o.id), o.data, setOpts(o.data, o.opts || {}));
      }
      return b.commit();
    },
    async add(col, data) { return (await F.addDoc(F.collection(db, col), data)).id; },
    remove: (col, id) => F.deleteDoc(F.doc(db, col, id)),
    transaction: (fn) => F.runTransaction(db, (t) => fn({
      async get(col, id) { const s = await t.get(F.doc(db, col, id)); return s.exists() ? docOf(s) : null; },
      set: (col, id, data, opts = {}) => t.set(F.doc(db, col, id), data, setOpts(data, opts)),
      remove: (col, id) => t.delete(F.doc(db, col, id)),
      update: (col, id, patch) => t.update(F.doc(db, col, id), patch),
    })),
    serverTime: () => F.serverTimestamp(),
    isOnline: () => online,
  };
}

async function load() {
  try {
    return window.__FAMILY_FB_FAKE__ ? (await import("../tests/fake-firebase.js")).fb : await createReal();
  } catch (e) {
    console.error("Firebase konnte nicht geladen werden", e);
    const msg = document.createElement("p");
    msg.style.cssText = "padding:24px;font:800 16px Nunito,system-ui,sans-serif;color:#B0264F";
    msg.textContent = "Die App konnte nicht geladen werden. Bitte Internetverbindung prüfen und die Seite neu laden.";
    document.body.replaceChildren(msg);
    return new Promise(() => {}); // Rest der App nicht starten
  }
}

export const fb = await load();
