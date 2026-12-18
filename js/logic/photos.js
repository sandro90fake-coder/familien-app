// Kleine Ablage der Personenfotos: der Store schreibt, dom.js liest (so gibt es keinen Import-Zyklus).
let photos = {};

/** docs: [{id, photo}] aus der Collection `people`. Gibt die Map {C|S|M|N: dataUrl} zurück. */
export function setPhotos(docs) {
  photos = {};
  for (const d of docs || []) if (d && typeof d.photo === "string" && /^data:image\/(jpeg|png|webp);/.test(d.photo)) photos[d.id] = d.photo;
  return photos;
}
export function photoOf(key) { return photos[key] || null; }
