import { store } from "../../store.js";
import { PEOPLE } from "../../config.js";
import { registerView } from "../shell.js";
import { h, icon, avatar } from "../dom.js";
import { photoOf } from "../../logic/photos.js";
import { KID_ICONS, kidIcon } from "../kid-icons.js";
import { buildDay } from "../../logic/today.js";
import { dayKey } from "../../logic/dates.js";
import { kidData } from "../../logic/chests.js";
import { holdButton } from "../hold.js";
import { guarded } from "../toast.js";
import { chestSvg } from "../chest.js";
import { currentKid, setKid, KID_BG } from "../kid.js";

export function kidSwitch(kid, size) {
  return h("div", { class: "kid-switch", role: "group", "aria-label": "Kind wählen" },
    ["M", "N"].map((id) => {
      const p = PEOPLE[id], on = id === kid;
      return h("button", { type: "button", class: "kid-pick", "data-kid": id, "aria-pressed": on ? "true" : "false", "aria-label": p.name,
        style: { width: size + "px", height: size + "px", background: p.tint, color: p.dark, borderColor: p.strong, boxShadow: on ? `0 0 0 4px ${p.strong}` : "none", overflow: "hidden" },
        onclick: () => setKid(id) }, photoOf(id) ? avatar(id, size - 6, { border: "0" }) : p.name[0]);
    }));
}

export function starCard(stars) {
  const slots = Array.from({ length: 10 }, (_, i) => {
    const s = icon("star", 28, 1.6); s.firstChild.setAttribute("fill", i < stars ? "#FFC23D" : "none");
    s.firstChild.style.color = "#E0A100"; return s;
  });
  return h("div", { class: "star-card" },
    h("div", { class: "star-top" },
      h("div", { class: "star-txt" }, h("div", { class: "star-n", "data-stars": true }, `${stars} Sterne`),
        h("div", { class: "star-s" }, "Sammle Sterne für eine Schatztruhe")),
      h("a", { class: "chests-link", href: "#/schatz", "data-chests-link": true }, chestSvg(false, ["#B9733A", "#D18A4A"], 26), "Truhen")),
    h("div", { class: "star-slots", role: "img", "aria-label": `${stars} Sterne` }, slots));
}

function tile(it, todo, kid, today) {
  const def = KID_ICONS[it.icon];
  const ic = def ? kidIcon(it.icon, 64) : icon("star", 64, 1.6);
  ic.classList.add("tile-ic");
  const p = PEOPLE[kid];
  return h("button", { type: "button", class: "tile" + (it.done ? " done" : ""), "data-tile": it.id, "aria-pressed": it.done ? "true" : "false",
    style: it.done ? { background: p.tint, borderColor: p.strong } : null,
    onclick: () => guarded(store.toggleTodo(todo, today, kid)) },
    ic, h("div", { class: "tile-l" }, def ? def.label : it.title),
    it.done && h("span", { class: "tile-check", "data-check": true }, icon("check", 22, 3.5)));
}

registerView("kinder", (state) => {
  const kid = currentKid();
  const now = new Date(), today = dayKey(now);
  const items = (buildDay(now, state)[kid] || []).filter((i) => i.kind === "todo");
  const { stars } = kidData(state.kids[kid], kid);
  const tiles = items.map((it) => tile(it, state.todos.find((t) => t.id === it.id) || { id: it.id, stars: it.stars, people: it.people }, kid, today));
  return h("div", { "data-view": "kinder", class: "kid-screen", style: { background: KID_BG[kid] } },
    h("div", { class: "kid-bar" },
      holdButton({ id: "eltern", label: "Eltern", cls: "hold-quiet", lead: icon("back", 18, 2.5), onDone: () => { location.hash = "#/heute"; } }),
      kidSwitch(kid, 52)),
    h("div", { class: "kid-hello" }, h("h1", {}, `Hallo ${PEOPLE[kid].name}!`), starCard(stars)),
    tiles.length ? h("div", { class: "tiles", "data-tiles": true }, tiles)
      : h("div", { class: "kid-empty" }, "Heute gibt es nichts zu tun"));
}, { chrome: false });
