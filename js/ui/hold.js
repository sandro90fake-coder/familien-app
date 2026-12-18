import { h } from "./dom.js";

/** Knopf, der 2 s gedrückt gehalten werden muss. Kurzes Tippen zeigt nur den Hinweis. */
export function holdButton({ label, id, cls = "", onDone, ms = 2000, lead }) {
  const fill = h("span", { class: "hold-fill" });
  const hint = h("span", { class: "hold-hint", role: "status" });
  let timer = null, hintTimer = null;
  const reset = () => { clearTimeout(timer); timer = null; fill.style.transitionDuration = "150ms"; btn.classList.remove("holding"); };
  const btn = h("button", { type: "button", class: "hold " + cls, "data-hold": id,
    oncontextmenu: (e) => e.preventDefault(),
    onpointerdown: (e) => {
      if (e.button > 0 || timer) return;
      hint.textContent = "";
      fill.style.transitionDuration = ms + "ms";
      btn.classList.add("holding");
      timer = setTimeout(() => { reset(); onDone(); }, ms);
    },
    onpointerup: () => {
      if (!timer) return;
      reset();
      hint.textContent = "Gedrückt halten";
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => { hint.textContent = ""; }, 2500);
    },
    onpointerleave: reset, onpointercancel: reset,
    onclick: (e) => {                      // Tastatur: nur Hinweis
      if (e.detail === 0) { hint.textContent = "Gedrückt halten"; }
    },
  }, fill, h("span", { class: "hold-l" }, lead, label));
  return h("span", { class: "hold-wrap" }, btn, hint);
}
