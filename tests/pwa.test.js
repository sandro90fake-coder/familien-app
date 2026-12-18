import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), "utf8");
function walk(d) {
  return readdirSync(join(root, d)).flatMap((f) => {
    const p = `${d}/${f}`;
    return statSync(join(root, p)).isDirectory() ? walk(p) : [p];
  });
}

test("Manifest hat die vereinbarten Werte und relative URLs", () => {
  const m = JSON.parse(read("manifest.webmanifest"));
  assert.equal(m.name, "Familie Scarpatetti");
  assert.equal(m.short_name, "Familie");
  assert.equal(m.lang, "de-CH");
  assert.equal(m.display, "standalone");
  assert.equal(m.background_color, "#FFF9F2");
  assert.equal(m.theme_color, "#FFF9F2");
  assert.equal(m.start_url, "./");
  assert.equal(m.scope, "./");
  const sizes = m.icons.map((i) => i.sizes);
  assert.ok(sizes.includes("192x192") && sizes.includes("512x512"));
  for (const i of m.icons) assert.ok(existsSync(join(root, i.src)), i.src);
});

test("index.html verlinkt Manifest und Apple-Touch-Icon", () => {
  const h = read("index.html");
  assert.match(h, /rel="manifest" href="manifest\.webmanifest"/);
  assert.match(h, /rel="apple-touch-icon" href="icons\/apple-touch-icon\.png"/);
  assert.ok(existsSync(join(root, "icons/apple-touch-icon.png")));
});

test("Service Worker legt alle App-Dateien vor", () => {
  const sw = read("sw.js");
  const files = ["index.html", "css/app.css", "manifest.webmanifest", ...walk("js"), ...walk("icons")];
  for (const f of files) assert.ok(sw.includes(`"${f}"`), `fehlt im Precache: ${f}`);
  assert.match(sw, /familie-v\d+/);
  assert.ok(!sw.includes('"tests/'));
});

test("Service Worker holt das Firebase-SDK schon bei der Installation (3 Adressen, Version wie firebase.js)", () => {
  const sw = read("sw.js");
  const v = read("js/firebase.js").match(/firebasejs\/(\d+\.\d+\.\d+)/)[1];
  assert.ok(sw.includes(`firebasejs/${v}`), "Version in sw.js stimmt nicht mit firebase.js überein");
  for (const f of ["firebase-app.js", "firebase-auth.js", "firebase-firestore.js"]) assert.ok(sw.includes(f), f);
  assert.match(sw, /mode: "cors"/);
  assert.match(sw, /catch \(err\)/);   // pro Adresse abgefangen: Installation scheitert nicht
});

test("Registrierung in main.js ist relativ und abschaltbar", () => {
  const m = read("js/main.js");
  assert.match(m, /serviceWorker\.register\("\.\/sw\.js"\)/);
  assert.match(m, /__ENABLE_SW__/);
});

test("README: öffentliches Repo, docs/ nicht hochladen, Kleinbuchstaben, Zeitzone, Testeinladung, zweiter Start", () => {
  const r = read("README.md");
  for (const s of ["Public", "docs/", "tools/", "Kleinbuchstaben", "europe-west6", "E-Mail/Passwort", "Zürich", "syncInvites", "Nino: Test", "nochmals anmelden", "ein zweites Mal"])
    assert.ok(r.includes(s), s);
});

test("README nennt die wichtigen Schritte", () => {
  const r = read("README.md");
  for (const s of ["Autorisierte Domains", "FAMILIEN-EMAIL", "Skripteigenschaften", "Zum Home-Bildschirm", "setup", "Wenn etwas nicht geht", "familie.scarpatetti.app@gmail.com"])
    assert.ok(r.includes(s), s);
});
