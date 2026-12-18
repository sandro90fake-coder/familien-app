import { PEOPLE } from "../config.js";
import { photoOf } from "../logic/photos.js";

/** h("div", {class:"x", onclick:fn}, child, "text", [children]) */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k === "class") el.className = v;
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, v);
  }
  const add = (c) => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(add);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  };
  children.forEach(add);
  return el;
}

const ICONS = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  cart: '<path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L21 8H6"/><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/>',
  list: '<path d="M4 6l1.5 1.5L8 5M4 13l1.5 1.5L8 12M4 20l1.5 1.5L8 19M11 6h9M11 13h9M11 20h9"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  repeat: '<path d="M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
};

export function icon(name, size = 24, sw = 2) {
  const wrap = document.createElement("span");
  wrap.style.display = "inline-flex";
  wrap.innerHTML = `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
  return wrap;
}

/** Runder Personen-Avatar mit Buchstaben-Schlüssel. */
export function avatar(key, size = 28, extra = {}) {
  const p = PEOPLE[key] || { name: String(key ?? "?"), tint: "#EEE", dark: "#444", strong: "#999" };
  const photo = photoOf(key);
  if (photo) {
    return h("img", { class: "avatar avatar-photo", src: photo, alt: p.name, draggable: "false",
      style: { width: size + "px", height: size + "px", flex: "none", borderRadius: "50%", objectFit: "cover",
        background: p.tint, border: `${size >= 60 ? 4 : 2}px solid ${p.strong}`, boxSizing: "border-box", ...extra } });
  }
  return h("div", {
    class: "avatar",
    "aria-label": p.name,
    style: {
      width: size + "px", height: size + "px", flex: "none", borderRadius: "50%",
      background: p.tint, color: p.dark, border: `${size >= 60 ? 4 : 2}px solid ${p.strong}`,
      display: "flex", alignItems: "center", justifyContent: "center",
      fontWeight: "900", fontSize: Math.round(size * 0.46) + "px", ...extra,
    },
  }, String(key ?? "?").slice(0, 1));
}
