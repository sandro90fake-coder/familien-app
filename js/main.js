import { mount } from "./ui/shell.js";
import "./ui/views/heute.js";
import "./ui/views/ohne-person.js";
import "./ui/views/termin.js";
import "./ui/views/woche.js";
import "./ui/views/plan.js";
import "./ui/views/einkauf.js";
import "./ui/views/todos.js";
import "./ui/views/kinder.js";
import "./ui/views/schatz.js";
import "./ui/views/truhen.js";
import "./ui/views/familie.js";
import { initPopup } from "./ui/popup.js";

mount(document.getElementById("app"));
initPopup();

// Offline-Start: nur im echten Betrieb (in den Tests nur mit window.__ENABLE_SW__)
if ("serviceWorker" in navigator && (!window.__FAMILY_FB_FAKE__ || window.__ENABLE_SW__)) {
  const reg = () => navigator.serviceWorker.register("./sw.js").catch((e) => console.warn("sw", e));
  if (document.readyState === "complete") reg();
  else window.addEventListener("load", reg);
}
