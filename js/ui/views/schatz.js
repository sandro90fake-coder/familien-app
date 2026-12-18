import { store } from "../../store.js";
import { registerView } from "../shell.js";
import { h, icon } from "../dom.js";
import { kidData, CHEST_COLORS } from "../../logic/chests.js";
import { holdButton } from "../hold.js";
import { guarded } from "../toast.js";
import { chestSvg } from "../chest.js";
import { currentKid, KID_BG } from "../kid.js";

const opened = new Map();   // «kid:index» → Truhe zum Zeitpunkt des Öffnens (nur diese Seitensitzung)

function card(kid, i, chest, stars) {
  const key = `${kid}:${i}`, got = opened.get(key);
  const body = [h("div", { class: "ch-name" }, chest.name)];
  if (got) {
    body.push(h("div", { class: "ch-open" }, "Geöffnet!"),
      h("div", { class: "ch-content", "data-chest-content": true }, got.content || "Überraschung!"));
    if (got.image) body.push(h("img", { class: "ch-img", "data-chest-image": true, alt: "", src: got.image }));
  } else {
    const can = stars >= chest.cost;
    body.push(h("button", { type: "button", class: "ch-btn" + (can ? " can" : ""), "data-open-chest": i, disabled: !can,
      onclick: () => guarded(store.redeemChest(kid, i).then((c) => {
        if (!c) return;
        opened.set(key, c);
        store._emit();
      })) }, can ? `Öffnen für ${chest.cost} ★` : `Noch ${chest.cost - stars} ★ sammeln`));
  }
  return h("div", { class: "ch-card", "data-chest": i }, chestSvg(!!got, CHEST_COLORS[i], 96), h("div", { class: "ch-main" }, body));
}

registerView("schatz", (state) => {
  const kid = currentKid();
  const { stars, chests } = kidData(state.kids[kid], kid);
  return h("div", { "data-view": "schatz", class: "kid-screen", style: { background: KID_BG[kid] } },
    h("div", { class: "kid-bar" },
      h("a", { class: "kid-back", href: "#/kinder" }, icon("back", 18, 2.5), "Aufgaben"),
      h("div", { class: "balance", "data-balance": true }, icon("star", 28, 1.6), h("b", {}, String(stars)))),
    h("h1", {}, "Schatztruhen"),
    h("div", { class: "ch-grid" }, chests.map((c, i) => card(kid, i, c, stars))),
    holdButton({ id: "truhen", label: "Truhen einrichten (Eltern)", cls: "hold-link", onDone: () => { location.hash = "#/truhen"; } }));
}, { chrome: false });
