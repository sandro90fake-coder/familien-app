import test from "node:test";
import assert from "node:assert/strict";
import { validSyncUrl, interpret, MSG } from "../js/logic/sync.js";

test("validSyncUrl: nur Apps-Script-Adresse mit key", () => {
  assert.ok(validSyncUrl("https://script.google.com/macros/s/AKx/exec?key=abc"));
  assert.ok(validSyncUrl("  https://script.google.com/macros/s/AKx/exec?key=abc  "));
  for (const bad of ["", null, "hallo", "https://script.google.com/macros/s/AKx/exec", "https://script.google.com/macros/s/AKx/exec?key=",
    "http://script.google.com/macros/s/AKx/exec?key=a", "https://evil.example/macros/s/AKx/exec?key=a"]) assert.ok(!validSyncUrl(bad), String(bad));
});
test("interpret: ok, busy, Fehler, unlesbar", () => {
  assert.equal(interpret('{"ok":true,"at":"x"}'), MSG.done);
  assert.equal(interpret('{"ok":true,"busy":true}'), MSG.busy);
  assert.equal(interpret('{"ok":false,"error":"forbidden"}'), MSG.failed);
  assert.equal(interpret("<html>"), null);
  assert.equal(interpret("null"), null);
});
