import { fb } from "../firebase.js";
import { store } from "../store.js";
import { PEOPLE } from "../config.js";
import { h, icon, avatar } from "./dom.js";

const TABS = [
  ["Heute", "home", "#/heute", ["heute", "ohne-person", "termin"]],
  ["Woche", "cal", "#/woche", ["woche", "plan"]],
  ["Einkauf", "cart", "#/einkauf", ["einkauf"]],
  ["To-dos", "list", "#/todos", ["todos"]],
  ["Kinder", "star", "#/kinder", ["kinder", "schatz", "truhen"]],
];
const ROUTES = ["heute", "ohne-person", "termin", "woche", "plan", "einkauf", "todos", "kinder", "schatz", "truhen", "familie"];

const views = {};
const live = {};          // optionale Direkt-Aktualisierung einer Ansicht, während ein Eingabefeld Fokus hat
const KID_ROUTE_KEY = "familie.route";
const KID_ROUTES = ["kinder", "schatz"];
const ERRORS = {
  denied: "Keine Verbindung zu den Daten – bitte Anmeldung und Regeln prüfen.",
  quota: "Zu viele Zugriffe heute – Daten werden morgen wieder aktualisiert.",
};
const bare = new Set();   // Ansichten ohne Leiste/Seitenleiste (Kinder-Modus)
/** opts.chrome === false: Vollbild ohne Navigation und ohne «Person wechseln».
 *  opts.live(state): aktualisiert die Ansicht an Ort und Stelle (true = erledigt), damit ein fokussiertes Feld (iOS-Tastatur) bleibt. */
export function registerView(name, render, opts = {}) {
  views[name] = render;
  if (opts.live) live[name] = opts.live; else delete live[name];
  if (opts.chrome === false) bare.add(name); else bare.delete(name);
}

/** true, wenn die aktuelle Ansicht ohne Navigation läuft (Kinder-Modus). */
export function isBareRoute() { return bare.has(parseHash(location.hash).name); }

export function parseHash(hash) {
  const parts = (hash || "").replace(/^#\/?/, "").split("/").filter(Boolean);
  const name = parts[0];
  if (!ROUTES.includes(name)) return { name: "heute", params: {} };
  return { name, params: { id: parts[1] ? decodeURIComponent(parts[1]) : undefined } };
}

function nav(kind, active) {
  const el = h("nav", { "data-nav": kind, "aria-label": "Hauptmenü" });
  if (kind === "rail") el.append(h("div", { class: "logo" }, icon("home", 26, 2.2)));
  for (const [label, ic, href, names] of TABS) {
    const on = names.includes(active);
    el.append(h("a", { class: "nav-tab" + (on ? " on" : ""), href, "aria-current": on ? "page" : null },
      h("div", { class: "pill" }, icon(ic, kind === "rail" ? 24 : 22, on ? 2.2 : 2)), label));
  }
  return el;
}

function renderView(route) {
  const render = views[route.name];
  try {
    if (render) return render(store.state, route.params);
    return h("div", { "data-view": route.name, class: "placeholder" }, "Kommt bald");
  } catch (e) {
    console.warn("view", route.name, e);
    return h("div", { "data-view": route.name, class: "placeholder" }, "Da ist etwas schiefgegangen.");
  }
}

function loginScreen(root, message) {
  const err = h("p", { class: "error", role: "alert" }, message || "");
  const email = h("input", { type: "email", autocomplete: "username", required: true });
  const pw = h("input", { type: "password", autocomplete: "current-password", required: true });
  const btn = h("button", { class: "btn", type: "submit" }, "Anmelden");
  const form = h("form", { class: "card", onsubmit: async (e) => {
    e.preventDefault();
    err.textContent = "";
    btn.disabled = true;
    try { await fb.signIn(email.value.trim(), pw.value); }
    catch { err.textContent = "Anmeldung fehlgeschlagen. Bitte E-Mail und Passwort prüfen."; }
    finally { btn.disabled = false; }
  } },
    h("h1", {}, "Familie"),
    h("label", {}, "E-Mail", email),
    h("label", {}, "Passwort", pw),
    err, btn);
  root.replaceChildren(h("div", { class: "center" }, form));
}

function pickerScreen(root) {
  const buttons = Object.entries(PEOPLE).map(([key, p]) =>
    h("button", { class: "pick", "data-pick": key, style: { background: p.tint, color: p.dark, borderColor: p.strong },
      onclick: () => store.setMe(key) }, avatar(key, 64), p.name));
  root.replaceChildren(h("div", { class: "center" }, h("div", { class: "picker-wrap" },
    h("h1", {}, "Wer bist du?"), h("div", { class: "picker" }, buttons))));
}

let lastRouteKey = null;

/** Fehlerbanner (Rechte/Quote) und Hinweis «Offline» über der Ansicht. */
function statusBits() {
  const { error, offline } = store.state;
  return [
    error && ERRORS[error] && h("div", { class: "err-banner", role: "alert", "data-banner": error }, ERRORS[error]),
    offline && h("div", { class: "off-chip", role: "status", "data-chip": "offline" }, "Offline – wird später abgeglichen"),
  ];
}

/** Zuletzt benutzten Kinder-Modus merken, damit die App nach Neustart (start_url) dort weitermacht. */
function rememberRoute(name) {
  try { KID_ROUTES.includes(name) ? localStorage.setItem(KID_ROUTE_KEY, name) : localStorage.removeItem(KID_ROUTE_KEY); } catch {}
}
function savedKidRoute() {
  try { const r = localStorage.getItem(KID_ROUTE_KEY); return KID_ROUTES.includes(r) ? r : null; } catch { return null; }
}

function appScreen(root) {
  const route = parseHash(location.hash);
  const routeKey = route.name + "/" + (route.params.id || "");
  const prevScroll = root.querySelector(".main")?.scrollTop || 0;
  const view = renderView(route);
  rememberRoute(route.name);
  if (bare.has(route.name)) {
    const kmain = h("main", { class: "main kidmode" }, view);
    root.replaceChildren(h("div", { class: "app kidmode" }, kmain));
    if (routeKey === lastRouteKey) kmain.scrollTop = prevScroll;
    lastRouteKey = routeKey;
    return;
  }
  const main = h("main", { class: "main" }, statusBits(), view,
    h("div", { class: "shell-foot" },
      h("a", { class: "btn-quiet link-quiet", "data-action": "family-photos", href: "#/familie" }, "Familie & Fotos"),
      h("button", { class: "btn-quiet", "data-action": "switch-person", onclick: () => store.setMe(null) },
        `Person wechseln (${PEOPLE[store.state.me].name})`)));
  root.replaceChildren(h("div", { class: "app" }, nav("rail", route.name), main, nav("bar", route.name)));
  if (routeKey === lastRouteKey) main.scrollTop = prevScroll;
  lastRouteKey = routeKey;
}

/** Popups/Dialoge als <dialog> an document.body hängen und mit showModal() öffnen:
 *  solange ein <dialog open> existiert, werden Hintergrund-Redraws zurückgestellt. */
export function editing(root) {
  if (document.querySelector("dialog[open]")) return true;
  const a = document.activeElement;
  if (!a || !root.contains(a)) return false;
  if (a.isContentEditable) return true;
  return !!a.closest(".main") && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
}

export function mount(root) {
  let user, ready = false, started = false, screen = null, scheduled = false, pending = false;
  const drawNow = () => {
    let next;
    if (!ready) next = "blank";
    else if (!user) next = "login";
    else if (!PEOPLE[store.state.me]) next = "picker";
    else next = "app";
    if (next === "login" && screen === "login") return; // Formular nie neu aufbauen
    if (next === "app") {
      const route = parseHash(location.hash);
      const sameRoute = screen === "app" && lastRouteKey === route.name + "/" + (route.params.id || "");
      if (editing(root)) {
        if (sameRoute) {
          if (!(live[route.name] && live[route.name](store.state))) pending = true;
          return;
        }
        // Routenwechsel: sofort zeichnen, Fokus lösen (iOS blurt beim Tab-Tipp nicht).
        // Beim ersten Zeichnen ist kein Routenwechsel: ein schon offenes Pop-up bleibt.
        if (screen === "app") {
          document.activeElement?.blur?.();
          document.querySelector("dialog[open]")?.close?.();
        }
      }
    }
    pending = false;
    screen = next;
    if (next === "blank") root.replaceChildren();
    else if (next === "login") loginScreen(root);
    else if (next === "picker") pickerScreen(root);
    else appScreen(root);
  };
  const draw = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; drawNow(); });
  };
  const flush = () => setTimeout(() => { if (pending && !editing(root)) draw(); }, 0);
  root.addEventListener("focusout", flush);
  document.addEventListener("close", flush, true);   // <dialog> close
  document.addEventListener("cancel", flush, true);
  document.addEventListener("focusin", flush);
  document.addEventListener("pointerdown", flush, true);
  fb.onAuth((u) => {
    user = u; ready = true;
    if (u && !started) { started = true; store.start(); }
    if (!u && started) { started = false; store.stop(); }
    draw();
  });
  store.subscribe(draw);
  window.addEventListener("hashchange", draw);
  // Rückkehr in die App und Mitternacht: Tag neu berechnen (Heute/Kinder zeichnen mit dem aktuellen Datum)
  const refresh = () => { store.rollWindow(); draw(); };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refresh(); });
  const midnight = () => {
    const n = new Date();
    const ms = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 0, 0, 1) - n;
    setTimeout(() => { refresh(); midnight(); }, ms);
  };
  midnight();
  const raw = location.hash.replace(/^#\/?/, "").split("/")[0];
  // Ohne Adresse (Start vom Home-Bildschirm): im Kinder-Modus weitermachen, falls dort verlassen
  if (!ROUTES.includes(raw)) location.replace("#/" + (savedKidRoute() || "heute"));
  return { draw };
}
