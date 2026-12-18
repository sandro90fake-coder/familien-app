import { store } from "../store.js";
import { KIDS } from "../config.js";

const KEY = "familie.kid";

export function currentKid() {
  let k = null;
  try { k = localStorage.getItem(KEY); } catch {}
  if (KIDS.includes(k)) return k;
  return KIDS.includes(store.state.me) ? store.state.me : "N";
}
export function setKid(k) {
  try { localStorage.setItem(KEY, k); } catch {}
  store._emit();
}
export const KID_BG = { M: "#F6F2FF", N: "#FFF5E6" };
