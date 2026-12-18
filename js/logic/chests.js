import { CHEST_DEFAULTS } from "../config.js";

export const CHEST_NAMES = ["Kleine Truhe", "Mittlere Truhe", "Grosse Truhe"];
export const CHEST_COLORS = [["#C9824A", "#E39A5B"], ["#8F5BD1", "#A97BE6"], ["#2F86D6", "#56A3EA"]];

/** kids/{kid}-Dokument (oder fehlend) → { stars, chests[3] } mit Grundwerten. */
export function kidData(doc, kid) {
  const defs = CHEST_DEFAULTS[kid] || CHEST_DEFAULTS.N;
  const src = (doc && Array.isArray(doc.chests)) ? doc.chests : [];
  const chests = CHEST_NAMES.map((name, i) => {
    const c = src[i] || {};
    const cost = Number.isFinite(c.cost) && c.cost >= 1 ? Math.floor(c.cost) : defs[i];
    return { name: c.name || name, content: c.content || "", image: c.image || null, cost };
  });
  const stars = doc && Number.isFinite(doc.stars) ? Math.max(0, doc.stars) : 0;
  return { stars, chests };
}
