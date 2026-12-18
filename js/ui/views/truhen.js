import { store } from "../../store.js";
import { PEOPLE } from "../../config.js";
import { registerView } from "../shell.js";
import { h, icon, avatar } from "../dom.js";
import { kidData, CHEST_COLORS } from "../../logic/chests.js";
import { resizeToDataUrl } from "../../logic/image.js";
import { chestSvg } from "../chest.js";
import { guarded, toast, OFFLINE_MSG } from "../toast.js";
import { fb } from "../../firebase.js";

const PLACEHOLDERS = ["z.B. Glace", "z.B. Spielplatz-Ausflug", "z.B. Zoo-Besuch"];
let tab = null;
const drafts = {};   // kid → { dirty, chests:[{name,content,image,cost}] }  (überlebt Neuzeichnen)
const errors = {};   // «kid:i» → Fehlertext zum Bild
let saved = null;    // kid, für den «Gespeichert» gezeigt wird

function draftFor(state, kid) {
  const d = drafts[kid];
  if (d && d.dirty) return d;
  return (drafts[kid] = { dirty: false, chests: kidData(state.kids[kid], kid).chests });
}

function editor(kid, d, i, msgs) {
  const c = d.chests[i];
  // Handler arbeiten immer am aktuellen Entwurf: die Ansicht kann zwischenzeitlich neu gezeichnet worden sein.
  const cur = () => drafts[kid].chests[i];
  const mark = () => { drafts[kid].dirty = true; saved = null; };
  const preview = h("span", { class: "pic-body" });
  const paint = () => {
    preview.replaceChildren(...(c.image ? [h("img", { "data-preview": true, alt: "", src: c.image })] : [icon("plus", 22, 2.4), h("span", {}, "Bild")]));
  };
  paint();
  const file = h("input", { type: "file", accept: "image/*", class: "pic-file", "aria-label": `Bild für ${c.name}`,
    onchange: async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      const ek = `${kid}:${i}`;
      delete errors[ek];
      try {
        cur().image = await resizeToDataUrl(f);
        mark();
      } catch (e) {
        errors[ek] = e.message === "IMAGE_TOO_LARGE" ? "Das Bild ist zu gross" : "Das Bild konnte nicht gelesen werden";
      }
      file.value = "";
      store._emit();   // neu zeichnen (auch falls zwischenzeitlich schon neu gezeichnet wurde)
    } });
  const slot = h("button", { type: "button", class: "pic-slot", "data-picture-slot": true, "aria-label": "Bild wählen", onclick: () => file.click() }, preview);
  const cost = h("span", { class: "cost", "data-cost": true }, `${c.cost} ★`);
  const step = (d_) => () => { const x = cur(); x.cost = Math.min(99, Math.max(1, x.cost + d_)); cost.textContent = `${x.cost} ★`; mark(); };
  const input = h("input", { type: "text", "data-f": "content", id: `inh-${kid}-${i}`, placeholder: PLACEHOLDERS[i], value: c.content, autocomplete: "off",
    oninput: () => { cur().content = input.value; mark(); } });
  return h("div", { class: "ed-card", "data-chest-ed": i },
    h("div", { class: "ed-pic" }, slot, file),
    h("div", { class: "ed-fields" },
      h("div", { class: "ed-title" }, chestSvg(false, CHEST_COLORS[i], 30), c.name),
      h("label", { class: "sh-vh", for: `inh-${kid}-${i}` }, `Inhalt ${c.name}`), input,
      h("div", { class: "stepper" },
        h("button", { type: "button", "data-minus": true, "aria-label": "Weniger Sterne", onclick: step(-1) }, "−"), cost,
        h("button", { type: "button", "data-plus": true, "aria-label": "Mehr Sterne", onclick: step(1) }, "+")),
      msgs[i]));
}

registerView("truhen", (state) => {
  const kid = tab || (["M", "N"].includes(store.state.me) ? store.state.me : "N");
  const d = draftFor(state, kid);
  const msgs = [0, 1, 2].map((i) => h("div", { class: "error", role: "alert" }, errors[`${kid}:${i}`] || ""));
  const hint = h("div", { class: "hint ok", role: "status", "data-saved": true }, saved === kid ? "Gespeichert" : "");
  const save = h("button", { type: "button", class: "btn", "data-save": true, onclick: () => {
    if (!fb.isOnline()) { toast(OFFLINE_MSG); return; }
    const chests = drafts[kid].chests.map((c) => ({ name: c.name, content: c.content.trim(), image: c.image || null, cost: c.cost }));
    guarded(store.saveKid(kid, { chests }).then(() => { drafts[kid].dirty = false; saved = kid; hint.textContent = "Gespeichert"; }));
  } }, "Speichern");
  return h("div", { "data-view": "truhen", class: "stack" },
    h("a", { class: "back", href: "#/schatz" }, icon("back", 20, 2.5), "Schatztruhen"),
    h("div", { class: "view-head" }, h("div", {}, h("div", { class: "kicker" }, "Nur für Eltern"), h("h1", {}, "Truhen einrichten"))),
    h("div", { class: "ed-tabs" }, ["M", "N"].map((id) => {
      const p = PEOPLE[id], on = id === kid;
      return h("button", { type: "button", class: "ed-tab", "data-tab": id, "aria-pressed": on ? "true" : "false",
        style: { background: on ? p.tint : "#fff", borderColor: on ? p.strong : "#F0E6DA" },
        onclick: () => { tab = id; saved = null; store._emit(); } }, avatar(id, 30), p.name);
    })),
    h("p", { class: "tip" }, `Inhalt, Bild und Sterne für ${PEOPLE[kid].name}. Tippe auf ein Bildfeld, um ein Foto zu wählen.`),
    h("div", { class: "ed-grid" }, [0, 1, 2].map((i) => editor(kid, d, i, msgs))),
    h("div", { class: "ed-save" }, save, hint));
});
