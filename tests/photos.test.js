import { test } from "node:test";
import assert from "node:assert/strict";
import { squareCrop } from "../js/logic/image.js";
import { setPhotos, photoOf } from "../js/logic/photos.js";

test("squareCrop: Mitte bei Quer- und Hochformat", () => {
  assert.deepEqual(squareCrop(800, 600), { sx: 100, sy: 0, side: 600 });
  assert.deepEqual(squareCrop(600, 800), { sx: 0, sy: 100, side: 600 });
  assert.deepEqual(squareCrop(500, 500), { sx: 0, sy: 0, side: 500 });
});

test("photos: nur Bild-Daten-URLs, null/leer ignoriert, neu setzen ersetzt", () => {
  setPhotos([{ id: "N", photo: "data:image/jpeg;base64,AAA" }, { id: "M", photo: null }, { id: "C" }, { id: "S", photo: "http://x" }, { id: "X", photo: "data:image/svg+xml;base64,AAA" }, { id: "Y", photo: "data:text/html;base64,AAA" }]);
  assert.equal(photoOf("N"), "data:image/jpeg;base64,AAA");
  assert.equal(photoOf("M"), null); assert.equal(photoOf("C"), null); assert.equal(photoOf("S"), null);
  assert.equal(photoOf("X"), null); assert.equal(photoOf("Y"), null);
  setPhotos([{ id: "M", photo: "data:image/png;base64,AAA" }, { id: "C", photo: "data:image/webp;base64,AAA" }]);
  assert.ok(photoOf("M") && photoOf("C"));
  setPhotos([]);
  assert.equal(photoOf("N"), null);
});
