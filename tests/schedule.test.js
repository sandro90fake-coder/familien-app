import test from "node:test";
import assert from "node:assert/strict";
import { activePlan, blocksForDate, planStatus, copyPlan } from "../js/logic/schedule.js";

const d = (s) => { const [y, m, dd] = s.split("-").map(Number); return new Date(y, m - 1, dd); };
const mk = (id, name, from, to, blocks = {}) => ({
  id, kid: "N", name, from, to,
  blocks: { mo: [], di: [], mi: [], do: [], fr: [], ...blocks },
});
const H26 = mk("h", "H26", "2026-08-17", "2027-02-12", {
  fr: [{ start: "10:00", end: "11:00", label: "Turnen" }, { start: "08:00", end: "09:30", label: "Deutsch" }],
});
const F27 = mk("f", "F27", "2027-02-15", "2027-07-09", { mo: [{ start: "08:00", end: "09:00", label: "Mathe" }] });

test("activePlan wählt den Plan nach Datum", () => {
  assert.equal(activePlan([H26, F27], "N", d("2026-12-18")).id, "h");
  assert.equal(activePlan([H26, F27], "N", d("2027-02-15")).id, "f");
  assert.equal(activePlan([H26, F27], "N", d("2027-02-13")), null);
  assert.equal(activePlan([H26, F27], "M", d("2026-12-18")), null);
});

test("überlappende Pläne: späteres from gewinnt", () => {
  const F = { ...F27, from: "2027-02-01" };
  assert.equal(activePlan([H26, F], "N", d("2027-02-05")).id, "f");
  assert.equal(activePlan([F, H26], "N", d("2027-02-05")).id, "f");
});

test("blocksForDate sortiert, Wochenende leer", () => {
  const b = blocksForDate([H26, F27], "N", d("2026-12-18"));
  assert.deepEqual(b.map((x) => x.label), ["Deutsch", "Turnen"]);
  assert.deepEqual(blocksForDate([H26], "N", d("2026-12-19")), []);
  assert.deepEqual(blocksForDate([H26], "N", d("2026-12-20")), []);
  assert.deepEqual(blocksForDate([], "N", d("2026-12-18")), []);
});

test("planStatus", () => {
  const t = d("2026-12-18");
  assert.equal(planStatus(F27, t), "entwurf");
  assert.equal(planStatus(H26, t), "aktiv");
  assert.equal(planStatus(H26, d("2027-02-12")), "aktiv");
  assert.equal(planStatus(H26, d("2027-03-01")), "abgelaufen");
});

test("copyPlan kopiert Blöcke tief, ohne id", () => {
  const c = copyPlan(H26, { name: "H27", from: "2027-08-16", to: "2028-02-11" });
  assert.equal("id" in c, false);
  assert.equal(c.kid, "N");
  assert.equal(c.name, "H27");
  assert.deepEqual(c.blocks, H26.blocks);
  c.blocks.fr[0].label = "X";
  c.blocks.mo.push({ start: "1", end: "2", label: "Y" });
  assert.equal(H26.blocks.fr[0].label, "Turnen");
  assert.equal(H26.blocks.mo.length, 0);
});
