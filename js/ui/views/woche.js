import { store } from "../../store.js";
import { PEOPLE } from "../../config.js";
import { registerView } from "../shell.js";
import { h, icon, avatar } from "../dom.js";
import { buildWeek } from "../../logic/today.js";
import { addDays, dayKey, fmtDay, startOfWeek } from "../../logic/dates.js";
import { openNewEvent } from "../new-event.js";
import { syncButton } from "../sync-button.js";

let offset = 0;   // Wochen relativ zu heute
const ROWS = [["ALL", "Alle"], ["C", "Claudia"], ["S", "Sandro"], ["M", "Mauro"], ["N", "Nino"]];
const wide = window.matchMedia("(min-width: 900px)");
wide.addEventListener?.("change", () => store._emit());

const month = (d) => fmtDay(d).split(" ").pop();
const dnum = (d) => `${d.getDate()}.`;
const short = (d) => fmtDay(d).slice(0, 2);

function heading(days) {
  const a = days[0], b = days[6];
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}. – ${b.getDate()}. ${month(b)}`
    : `${a.getDate()}. ${month(a)} – ${b.getDate()}. ${month(b)}`;
}

function colorOf(it, row) {
  const p = PEOPLE[row] || PEOPLE[(it.people || [])[0]];
  return p || { tint: "#FFF1C9", dark: "#5C3F00", strong: "#FFC23D" };
}

function pill(it, row) {
  const c = colorOf(it, row);
  if (it.kind === "event") {
    return h("a", { class: "wk-it event", href: `#/termin/${encodeURIComponent(it.id)}`, style: { background: c.tint, color: c.dark } },
      h("span", { class: "wk-t" }, it.allDay ? "Ganztägig" : it.time), " ", it.title);
  }
  if (it.kind === "plan") {
    return h("div", { class: "wk-it plan", style: { background: c.tint, color: c.dark } },
      h("span", { class: "wk-t" }, it.time), " ", it.title);
  }
  return h("div", { class: "wk-it todo" + (it.done ? " done" : "") }, icon("check", 11, 3), " ", it.title);
}

function table(week, todayKey) {
  const head = h("tr", {}, h("th", { class: "wk-corner" }),
    week.days.map((d) => h("th", { class: "wk-dh" + (dayKey(d) === todayKey ? " today" : ""), "data-today": dayKey(d) === todayKey ? "" : null },
      h("div", { class: "wk-dn" }, short(d)), h("div", { class: "wk-dd" }, dnum(d)))));
  const body = ROWS.map(([k, label]) => h("tr", { "data-row": k },
    h("th", { class: "wk-rh", scope: "row" }, k === "ALL" ? h("span", { class: "wk-all" }, "Alle") : [avatar(k, 26), h("span", {}, label)]),
    week.days.map((d, i) => h("td", { class: dayKey(d) === todayKey ? "today" : "", "data-today": dayKey(d) === todayKey ? "" : null },
      week.rows[k][i].map((it) => pill(it, k))))));
  return h("div", { class: "wk-scroll" }, h("table", { class: "wk", "data-week": true }, h("thead", {}, head), h("tbody", {}, body)));
}

function list(week, todayKey) {
  return h("div", { class: "wk-list", "data-weeklist": true }, week.days.map((d, i) => {
    const isToday = dayKey(d) === todayKey;
    const groups = ROWS.map(([k, label]) => {
      const items = week.rows[k][i];
      if (!items.length) return null;
      return h("div", { class: "wk-g", "data-g": k },
        h("div", { class: "wk-gh" }, k === "ALL" ? "Alle" : [avatar(k, 20), label]),
        items.map((it) => pill(it, k)));
    });
    const any = groups.some(Boolean);
    return h("section", { class: "wk-day" + (isToday ? " today" : ""), "data-day": dayKey(d), "data-today": isToday ? "" : null },
      h("div", { class: "wk-dayh" }, fmtDay(d)),
      any ? groups : h("div", { class: "wk-empty" }, "Nichts geplant"));
  }));
}

registerView("woche", (state) => {
  const now = new Date();
  const todayKey = dayKey(now);
  const monday = addDays(startOfWeek(now), offset * 7);
  const week = buildWeek(monday, state);
  const go = (n) => () => { offset = n === 0 ? 0 : offset + n; store._emit(); };
  return h("div", { "data-view": "woche", class: "stack" },
    h("div", { class: "view-head" },
      h("div", {}, h("div", { class: "kicker" }, "Woche"), h("h1", {}, heading(week.days))),
      h("div", { class: "wk-nav" }, syncButton(),
        h("button", { class: "wk-b", "data-week-prev": true, "aria-label": "Vorige Woche", onclick: go(-1) }, "‹"),
        h("button", { class: "wk-b wk-today", "data-week-today": true, onclick: go(0) }, "Heute"),
        h("button", { class: "wk-b", "data-week-next": true, "aria-label": "Nächste Woche", onclick: go(1) }, "›"),
        h("button", { class: "wk-b wk-plus", "data-new-event": true, "aria-label": "Neuer Termin", onclick: () => openNewEvent(offset === 0 ? now : monday) }, icon("plus", 22, 2.6)))),
    wide.matches ? table(week, todayKey) : list(week, todayKey),
    h("a", { class: "shop-card", href: "#/plan" },
      h("span", { class: "shop-ic", style: { background: "#E3F0FF", color: "#1A5BA3" } }, icon("cal", 22, 2.2)),
      h("span", { class: "shop-t" }, h("span", { class: "shop-h" }, "Stundenpläne"),
        h("span", { class: "shop-s" }, "Mauro und Nino, pro Semester")),
      icon("chev", 18, 2.5)));
});
