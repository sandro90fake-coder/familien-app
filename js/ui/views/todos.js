import { store } from "../../store.js";
import { PEOPLE, ALL, KIDS } from "../../config.js";
import { registerView } from "../shell.js";
import { guarded } from "../toast.js";
import { h, icon, avatar } from "../dom.js";
import { dayKey, fmtDay, parseDay } from "../../logic/dates.js";
import { isTodoDueOn } from "../../logic/recurrence.js";
import { KID_ICONS, kidIcon } from "../kid-icons.js";

const WD = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];   // Mo = 1
const REPS = [["none", "Einmal"], ["daily", "Täglich"], ["weekly", "Wöchentlich"], ["monthly", "Monatlich"]];
const GROUPS = ["Für alle", "Eltern", "Kinder"];

const people = (t) => (Array.isArray(t.people) ? t.people : []);
const isAll = (t) => people(t).includes("ALL");
const groupOf = (t) => (isAll(t) ? "Für alle" : people(t).some((k) => KIDS.includes(k)) ? "Kinder" : "Eltern");
const dayLabel = (key) => fmtDay(parseDay(key)).split(", ")[1];

export function repeatText(t) {
  const r = t.repeat || { type: "none" };
  if (r.type === "daily") return "Täglich";
  if (r.type === "weekly") return "Jeden " + [...(r.weekdays || [])].sort((a, b) => a - b).map((d) => WD[d - 1]).join(", ");
  if (r.type === "monthly") return `Jeden Monat am ${r.dayOfMonth}.`;
  return t.due ? `Einmal · bis ${dayLabel(t.due)}` : "Einmal";
}

/** Wer hakt ab: angemeldete Person, wenn dabei, sonst die erste. */
function actor(t, me) {
  const ps = people(t);
  return ps.includes(me) ? me : ps[0];
}

/** Mehrere Personen und ich bin nicht dabei (Eltern, To-do für [M, N]): vor dem Abhaken wählen, für wen. */
const needsChoice = (t, me) => !isAll(t) && people(t).length > 1 && !people(t).includes(me);

let chooser = null;
/** Kleine Auswahl mit Avataren: für wen wird abgehakt? Haken zeigt, wer heute schon erledigt hat. */
function openChooser(t, today) {
  if (chooser) return;
  const close = () => { const d = chooser; chooser = null; if (d) { d.close(); d.remove(); } };
  const btns = people(t).filter((k) => PEOPLE[k]).map((k) => {
    const on = store.state.done.some((d) => d.id === `${t.id}_${today}_${k}`);
    return h("button", { type: "button", class: "ne-who" + (on ? " on" : ""), "data-choose": k, "aria-pressed": on ? "true" : "false",
      style: { borderColor: PEOPLE[k].strong, "--tint": PEOPLE[k].tint },
      onclick: () => { guarded(store.toggleTodo(t, today, k)); close(); } }, avatar(k, 36), PEOPLE[k].name, on && icon("check", 18, 3));
  });
  chooser = h("dialog", { class: "popup td-choose", "aria-label": "Für wen abhaken?" },
    h("h2", {}, `${t.title}: für wen?`), h("div", { class: "td-chooser" }, btns),
    h("button", { type: "button", class: "pop-later", "data-cancel": true, onclick: close }, "Abbrechen"));
  chooser.addEventListener("close", (ev) => { if (chooser === ev.target) chooser = null; ev.target.remove(); });
  document.body.append(chooser);
  chooser.showModal();
}

function row(t, today, now) {
  const due = isTodoDueOn(t, now);
  const me = store.state.me;
  const choose = needsChoice(t, me);
  const person = isAll(t) ? "ALL" : actor(t, me);
  const isDone = (p) => store.state.done.some((d) => d.id === `${t.id}_${today}_${p}`);
  const done = due && person && (choose ? people(t).every(isDone) : isDone(person));
  const open = () => openTodoEditor(t);
  const ps = people(t);
  const overdue = (t.repeat?.type || "none") === "none" && t.due && today > t.due && !done;
  return h("div", { class: "td-row", "data-todo-row": t.id },
    due && person && h("button", { type: "button", class: "td-check", "data-todo-check": true, "aria-pressed": done ? "true" : "false",
      "aria-label": `${t.title} erledigt`,
      onclick: () => (choose ? openChooser(t, today) : guarded(store.toggleTodo(t, today, person))) },
      h("span", { class: "box sh-box" + (done ? " on" : "") }, done && icon("check", 14, 3.2))),
    h("button", { type: "button", class: "td-main", onclick: open },
      h("span", { class: "td-tx" }, h("span", { class: "td-t" }, t.title),
        h("span", { class: "td-s" }, repeatText(t), overdue && [" · ", h("span", { class: "td-over", "data-overdue": true }, "überfällig")])),
      t.stars > 0 && h("span", { class: "td-stars" }, `${t.stars} ★`),
      isAll(t) ? h("span", { class: "td-all" }, "Alle") : h("span", { class: "td-av" }, ps.filter((k) => PEOPLE[k]).map((k) => avatar(k, 28)))));
}

registerView("todos", (state) => {
  const now = new Date();
  const today = dayKey(now);
  const live = state.todos.filter((t) => !t.archived);
  const byTitle = (a, b) => String(a.title).localeCompare(String(b.title), "de");
  return h("div", { "data-view": "todos", class: "stack" },
    h("div", { class: "view-head" },
      h("div", {}, h("div", { class: "kicker" }, `${live.length} To-do${live.length === 1 ? "" : "s"}`), h("h1", {}, "To-dos")),
      h("button", { type: "button", class: "btn td-new", "data-new-todo": true, onclick: () => openTodoEditor(null) }, "+ Neues To-do")),
    live.length === 0 && h("div", { class: "placeholder", "data-empty": true }, "Noch keine To-dos"),
    GROUPS.map((g) => {
      const items = live.filter((t) => groupOf(t) === g).sort(byTitle);
      return items.length > 0 && h("section", { class: "td-group", "data-group": g },
        h("div", { class: "td-gh" }, g), items.map((t) => row(t, today, now)));
    }));
});

let dialog = null;

/** Editor als <dialog> an document.body (neu: todo = null). */
export function openTodoEditor(todo) {
  if (dialog) return;
  const edit = !!todo;
  const r0 = todo?.repeat || { type: "none" };
  let who = new Set(people(todo || {}));
  let rep = r0.type || "none";
  let days = new Set(r0.weekdays || []);
  let stars = todo?.stars || 0;
  let iconKey = todo?.icon || null;

  const title = h("input", { type: "text", "data-f": "title", value: todo?.title || "", placeholder: "z. B. Krankenkasse bezahlen", autocomplete: "off", "aria-label": "Titel" });
  const dom = h("input", { type: "number", "data-f": "dom", min: 1, max: 31, inputmode: "numeric", value: r0.dayOfMonth || 1, "aria-label": "Am Tag" });
  const due = h("input", { type: "date", "data-f": "due", value: todo?.due || "", "aria-label": "Bis" });
  const error = h("p", { class: "error", role: "alert", "data-f": "error" });
  const whoBox = h("div", { class: "ne-whos td-whos" });
  const repBox = h("div", { class: "td-chips" });
  const detail = h("div", { class: "td-detail" });
  const kidBox = h("div", { class: "td-kid" });
  const actions = h("div", { class: "ne-btns" });

  const hasKid = () => !who.has("ALL") && [...who].some((k) => KIDS.includes(k));
  const pressed = (b, on) => { b.setAttribute("aria-pressed", on ? "true" : "false"); b.classList.toggle("on", on); };

  const finish = () => { const d = dialog; dialog = null; if (d) { d.close(); d.remove(); } };

  const paintWho = () => {
    whoBox.replaceChildren(...ALL.map((k) => {
      const b = h("button", { type: "button", class: "ne-who", "data-who": k, style: { borderColor: PEOPLE[k].strong },
        onclick: () => { who.delete("ALL"); who.has(k) ? who.delete(k) : who.add(k); paint(); } }, avatar(k, 30), PEOPLE[k].name);
      pressed(b, who.has(k)); return b;
    }), (() => {
      const b = h("button", { type: "button", class: "ne-who ne-all", "data-who": "ALL",
        onclick: () => { who = who.has("ALL") ? new Set() : new Set(["ALL"]); paint(); } }, "Alle");
      pressed(b, who.has("ALL")); return b;
    })());
  };
  const paintRep = () => {
    repBox.replaceChildren(...REPS.map(([k, label]) => {
      const b = h("button", { type: "button", class: "td-chip", "data-rep": k, onclick: () => { rep = k; paint(); } }, label);
      pressed(b, rep === k); return b;
    }));
    due.parentElement && (due.parentElement.hidden = rep !== "none");
    dom.parentElement && (dom.parentElement.hidden = rep !== "monthly");
    wdBox.hidden = rep !== "weekly";
    hint.hidden = rep !== "monthly";
    hint.textContent = `Jeden Monat am ${dom.value || "…"}.`;
  };
  const wdBox = h("div", { class: "td-wds", "data-wds": true }, WD.map((n, i) => {
    const b = h("button", { type: "button", class: "td-wd", "data-wd": i + 1, onclick: () => { days.has(i + 1) ? days.delete(i + 1) : days.add(i + 1); pressed(b, days.has(i + 1)); } }, n);
    pressed(b, days.has(i + 1)); return b;
  }));
  const hint = h("div", { class: "td-hint" });
  dom.addEventListener("input", () => { hint.textContent = `Jeden Monat am ${dom.value || "…"}.`; });
  detail.append(wdBox, h("label", { class: "ne-l" }, "Am Tag", dom), h("label", { class: "ne-l" }, "Bis (optional)", due), hint);

  const paintKid = () => {
    if (!hasKid()) { kidBox.replaceChildren(); return; }
    const st = h("div", { class: "ne-l", "data-stars": true }, "Sterne",
      h("div", { class: "td-chips" }, [0, 1, 2, 3].map((n) => {
        const b = h("button", { type: "button", class: "td-chip", "data-star": n, onclick: () => { stars = n; paintKid(); } }, n === 0 ? "0" : `${n} ★`);
        pressed(b, stars === n); return b;
      })));
    const ic = h("div", { class: "ne-l", "data-icons": true }, "Symbol",
      h("div", { class: "td-icons" }, Object.entries(KID_ICONS).map(([k, d]) => {
        const b = h("button", { type: "button", class: "td-ic", "data-icon": k, "aria-label": d.label, title: d.label,
          onclick: () => { iconKey = iconKey === k ? null : k; paintKid(); } }, kidIcon(k, 26), h("span", {}, d.label));
        pressed(b, iconKey === k); return b;
      })));
    kidBox.replaceChildren(st, ic);
  };
  function paint() { paintWho(); paintRep(); paintKid(); }

  const fail = (msg) => { error.textContent = msg; };
  const save = () => {
    const t = title.value.trim();
    if (!t) return fail("Bitte Titel eingeben");
    if (who.size === 0) return fail("Bitte mindestens eine Person wählen");
    let repeat = { type: rep }, dueVal = null;
    if (rep === "weekly") {
      if (days.size === 0) return fail("Bitte mindestens einen Wochentag wählen");
      repeat.weekdays = [...days].sort((a, b) => a - b);
    } else if (rep === "monthly") {
      const n = Number(dom.value);
      if (!Number.isInteger(n) || n < 1 || n > 31) return fail("Bitte Tag von 1 bis 31 wählen");
      repeat.dayOfMonth = n;
    } else if (rep === "none") dueVal = due.value || null;
    const kid = hasKid();
    const data = { title: t, people: who.has("ALL") ? ["ALL"] : ALL.filter((k) => who.has(k)), repeat, due: dueVal,
      stars: kid ? stars : 0, icon: kid ? iconKey : null, archived: false };
    if (edit) store.saveTodo({ ...data, id: todo.id });
    else store.saveTodo({ ...data, createdAt: new Date() });
    finish();
  };

  const showButtons = () => {
    actions.replaceChildren(
      edit && h("button", { type: "button", class: "pop-later td-del", "data-delete": true, onclick: showConfirm }, "Löschen"),
      h("button", { type: "button", class: "pop-later", "data-cancel": true, onclick: finish }, "Abbrechen"),
      h("button", { type: "button", class: "btn", "data-save": true, onclick: save }, "Speichern"));
  };
  function showConfirm() {
    actions.replaceChildren(h("div", { class: "td-confirm" }, "To-do löschen?"),
      h("button", { type: "button", class: "pop-later", "data-confirm-no": true, onclick: showButtons }, "Abbrechen"),
      h("button", { type: "button", class: "btn td-danger", "data-confirm-yes": true, onclick: () => {
        store.saveTodo({ id: todo.id, archived: true, completedDate: null }); finish();
      } }, "Löschen"));
  }

  dialog = h("dialog", { class: "popup newev todo-ed", "aria-labelledby": "tdtitle" },
    h("h2", { id: "tdtitle" }, edit ? "To-do bearbeiten" : "Neues To-do"),
    h("label", { class: "ne-l" }, "Titel", title),
    h("div", { class: "ne-l" }, "Wer?", whoBox),
    h("div", { class: "ne-l" }, "Wiederholen", repBox, detail),
    kidBox, error, actions);
  paint();
  showButtons();
  dialog.addEventListener("close", (ev) => { if (dialog === ev.target) dialog = null; ev.target.remove(); });
  document.body.append(dialog);
  dialog.showModal();
}
