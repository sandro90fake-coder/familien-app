// Kinder-Symbole (24×24, Strich-SVG). Task 9 (To-do-Editor) und Task 10 (Kinder-Modus) nutzen sie gemeinsam.
export const KID_ICONS = {
  zaehne: { label: "Zähne putzen", path: "M7 3c-2.2 0-4 1.8-4 4.5 0 2 1 3 1.4 5.2C4.9 15.6 5.2 21 7.2 21c1.8 0 1.8-5.5 4.8-5.5s3 5.5 4.8 5.5c2 0 2.3-5.4 2.8-8.3.4-2.2 1.4-3.2 1.4-5.2C21 4.8 19.2 3 17 3c-2 0-3 1.2-5 1.2S9 3 7 3z" },
  tisch: { label: "Tisch decken", path: "M12 6a6 6 0 1 0 0.01 0M3 3v5a2 2 0 0 0 4 0V3M5 8v13M21 3c-2 0-3 3-3 7h3v11" },
  aufraeumen: { label: "Aufräumen", path: "M4 10h16v10H4zM3 6h18v4H3zM10 14h4" },
  pyjama: { label: "Pyjama anziehen", path: "M8 3L3 6l2 5 3-1v11h8V10l3 1 2-5-5-3c0 2-1.8 3.2-4 3.2S8 5 8 3z" },
  haende: { label: "Hände waschen", path: "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11zM9.5 15a2.5 2.5 0 0 0 2.5 2.5" },
  anziehen: { label: "Anziehen", path: "M12 8V6.5a2 2 0 1 0-2-2M12 8l9 7.2a1 1 0 0 1-.6 1.8H3.6A1 1 0 0 1 3 15.2z" },
  bett: { label: "Bett machen", path: "M3 18V6M3 14h18v4M21 14v-2.5A2.5 2.5 0 0 0 18.5 9H11v5M7 12a1.5 1.5 0 1 0 0.01 0" },
  schuhe: { label: "Schuhe anziehen", path: "M3 17c0-4 2.5-3.5 3.5-7L8 6l4 3c2 1.2 4 1.2 5 3 1 1.2 4 1 4 4.5V18H3z" },
  giessen: { label: "Blumen giessen", path: "M4 10h10v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM14 12l5-4M8 10V8h2M4 13H2" },
  haustier: { label: "Haustier füttern", path: "M12 20c-3 0-5.5-1.8-5.5-4s2.5-4 5.5-4 5.5 1.8 5.5 4-2.5 4-5.5 4zM5.5 9.5a1.5 1.5 0 1 0 0.01 0M9.5 5.5a1.5 1.5 0 1 0 0.01 0M14.5 5.5a1.5 1.5 0 1 0 0.01 0M18.5 9.5a1.5 1.5 0 1 0 0.01 0" },
};

/** Kinder-Symbol als SVG-Element (leer, wenn der Schlüssel unbekannt ist). */
export function kidIcon(key, size = 24) {
  const wrap = document.createElement("span");
  wrap.style.display = "inline-flex";
  const def = KID_ICONS[key];
  if (!def) return wrap;
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
    "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(k, v);
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", def.path);
  svg.append(path);
  wrap.append(svg);
  return wrap;
}
