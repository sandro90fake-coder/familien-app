import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const src = fs.readFileSync(new URL("../apps-script/Code.gs", import.meta.url), "utf8");
const ctx = {};
vm.runInNewContext(src, ctx);
const clean = (x) => JSON.parse(JSON.stringify(x));
const p = (s) => clean(ctx.parseSubject(s));

test("einzelne Person mit Doppelpunkt", () => {
  assert.deepEqual(p("Nino: Zahnarzt"), { people: ["N"], title: "Zahnarzt" });
  assert.deepEqual(p("Nino:Zahnarzt"), { people: ["N"], title: "Zahnarzt" });
});
test("Gross/klein egal, ohne Doppelpunkt", () => {
  assert.deepEqual(p("NINO zahnarzt"), { people: ["N"], title: "zahnarzt" });
});
test("mehrere Personen in Betreff-Reihenfolge", () => {
  assert.deepEqual(p("Nino + Mauro: Kinderarzt"), { people: ["N", "M"], title: "Kinderarzt" });
  assert.deepEqual(p("Nino, Mauro und Mami: Arzt"), { people: ["N", "M", "C"], title: "Arzt" });
  assert.deepEqual(p("Mami + Nino: Arzt"), { people: ["C", "N"], title: "Arzt" });
  assert.deepEqual(p("Nino & Nino: X"), { people: ["N"], title: "X" });
});
test("Familie und Alle", () => {
  assert.deepEqual(p("Familie: Grosi besuchen"), { people: ["C", "S", "M", "N"], title: "Grosi besuchen" });
  assert.deepEqual(p("Alle: Znacht"), { people: ["C", "S", "M", "N"], title: "Znacht" });
});
test("Alias Papi", () => {
  assert.deepEqual(p("Papi: Velo-Service"), { people: ["S"], title: "Velo-Service" });
});
test("Name am Ende oder ohne Namen: keine Person", () => {
  assert.deepEqual(p("Zahnarzt Nino"), { people: [], title: "Zahnarzt Nino" });
  assert.deepEqual(p("Fotograf im Kindergarten"), { people: [], title: "Fotograf im Kindergarten" });
  assert.deepEqual(p(""), { people: [], title: "" });
});
test("Name nur als Wortteil zählt nicht; hängender Trenner", () => {
  assert.deepEqual(p("Ninofest"), { people: [], title: "Ninofest" });
  assert.deepEqual(p("Nino und Zahnarzt"), { people: ["N"], title: "und Zahnarzt" });
});
test("nur Name: Titel bleibt der Betreff", () => {
  assert.deepEqual(p("Nino"), { people: ["N"], title: "Nino" });
});
test("Name direkt vor Trenner: «Nino-Geburtstag» → Titel ohne führenden Strich", () => {
  assert.deepEqual(p("Nino-Geburtstag"), { people: ["N"], title: "Geburtstag" });
  assert.deepEqual(p("Nino - Geburtstag"), { people: ["N"], title: "Geburtstag" });
  assert.deepEqual(p("Mami, Nino; - Arzt"), { people: ["C", "N"], title: "Arzt" });
  assert.deepEqual(p("Nino: - Fotograf"), { people: ["N"], title: "Fotograf" });
  assert.deepEqual(p("Papi: Velo-Service"), { people: ["S"], title: "Velo-Service" });   // Bindestrich im Titel bleibt
});

test("Weiterleitungs-Präfixe und Markierungen werden ignoriert", () => {
  assert.deepEqual(p("FW: [EXTERNAL] Nino Augenarzt 10 Uhr"), { people: ["N"], title: "Augenarzt 10 Uhr" });
  assert.deepEqual(p("WG: AW: Mauro: Kinderarzt"), { people: ["M"], title: "Kinderarzt" });
  assert.deepEqual(p("Fwd: Familie: Grosi"), { people: ["C", "S", "M", "N"], title: "Grosi" });
  assert.deepEqual(p("RE: Rechnung"), { people: [], title: "Rechnung" });
});
