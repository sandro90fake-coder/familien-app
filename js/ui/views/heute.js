import { store } from "../../store.js";
import { PEOPLE } from "../../config.js";
import { registerView } from "../shell.js";
import { guarded } from "../toast.js";
import { h, icon, avatar } from "../dom.js";
import { buildDay } from "../../logic/today.js";
import { dayKey, fmtDay } from "../../logic/dates.js";
import { isUnassigned } from "../fmt.js";
import { syncButton } from "../sync-button.js";

function item(k, it, state, today) {
  const p = PEOPLE[k];
  if (it.kind === "plan") {
    return h("div", { class: "it plan", style: { background: p.tint } },
      h("div", { class: "it-t", style: { color: p.dark } }, `${it.time} · Stundenplan`),
      h("div", { class: "it-n" }, it.title));
  }
  if (it.kind === "event") {
    const inner = [
      h("div", { class: "it-t", style: { color: p.dark } }, it.allDay ? "Ganztägig" : it.time),
      h("div", { class: "it-n" }, it.title, it.invite && [" ", h("span", { class: "it-mail", title: "aus Einladung" }, icon("mail", 13, 2))])];
    return h("a", { class: "it event", href: `#/termin/${encodeURIComponent(it.id)}`, style: { borderColor: p.tint } }, inner);
  }
  const todo = state.todos.find((t) => t.id === it.id) || { id: it.id, stars: it.stars, people: it.people };
  return h("button", { class: "it todo" + (it.done ? " done" : ""), "data-todo": it.id, "aria-pressed": it.done ? "true" : "false",
    onclick: () => guarded(store.toggleTodo(todo, today, k)) },
    h("span", { class: "box" }, it.done && icon("check", 14, 3.2)),
    h("span", { class: "todo-n" }, it.title),
    it.overdue && h("span", { class: "todo-over", "data-overdue": true }, "überfällig"),
    it.stars ? h("span", { class: "todo-star" }, `+${it.stars} ★`) : it.repeat && h("span", { class: "todo-rep", title: "wiederkehrend" }, icon("repeat", 14, 2)));
}

function column(k, items, state, today) {
  const p = PEOPLE[k];
  const open = items.filter((i) => i.kind === "todo" && !i.done).length;
  return h("section", { class: "col", "data-person": k, "aria-label": p.name, style: { background: p.tint + "66" } },
    h("div", { class: "col-h" }, avatar(k, 34),
      h("div", {}, h("div", { class: "col-name" }, p.name), h("div", { class: "col-open" }, `${open} To-do${open === 1 ? "" : "s"} offen`))),
    items.map((it) => item(k, it, state, today)));
}

registerView("heute", (state) => {
  const now = new Date();
  const today = dayKey(now);
  const day = buildDay(now, state);
  const n = state.events.filter(isUnassigned).length;
  const openShop = state.shopping.filter((s) => !s.done);
  const names = openShop.slice(0, 4).map((s) => s.name).join(", ") + (openShop.length > 4 ? " …" : "");
  return h("div", { "data-view": "heute", class: "stack" },
    h("div", { class: "view-head" }, h("div", {}, h("div", { class: "kicker" }, "Heute"), h("h1", {}, fmtDay(now))), syncButton()),
    n > 0 && h("a", { class: "banner", href: "#/ohne-person" },
      h("span", { class: "banner-n" }, String(n)),
      h("span", { class: "banner-t" }, n === 1 ? "1 Termin ohne Person" : `${n} Termine ohne Person`), icon("chev", 16, 2.5)),
    h("div", { class: "cols", "data-cols": true }, Object.keys(PEOPLE).map((k) => column(k, day[k] || [], state, today))),
    h("a", { class: "shop-card", href: "#/einkauf" },
      h("span", { class: "shop-ic" }, icon("cart", 22, 2.2)),
      h("span", { class: "shop-t" }, h("span", { class: "shop-h" }, `Einkauf · ${openShop.length} offen`),
        names && h("span", { class: "shop-s" }, names)),
      icon("chev", 18, 2.5)));
});
