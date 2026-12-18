const CLOSED = (c, l, w) => `<svg aria-hidden="true" width="${w}" height="${Math.round(w * 52 / 64)}" viewBox="0 0 64 52"><path d="M6 22h52v24a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z" fill="${c}"/><path d="M6 22c0-10 6-16 14-16h24c8 0 14 6 14 16z" fill="${l}"/><rect x="4" y="20" width="56" height="6" rx="2" fill="#FFC23D"/><rect x="27" y="22" width="10" height="13" rx="2" fill="#FFC23D"/><circle cx="32" cy="29" r="2" fill="#7A5200"/></svg>`;
const OPEN = (c, l, w) => `<svg aria-hidden="true" width="${w}" height="${Math.round(w * 52 / 64)}" viewBox="0 0 64 52"><path d="M10 2l2 4 4 1-4 2-2 4-2-4-4-2 4-1zM54 4l1.5 3 3 1-3 1.5L54 13l-1.5-3.5-3-1.5 3-1z" fill="#FFC23D"/><path d="M8 20c2-8 8-12 14-12h20c6 0 12 4 14 12z" fill="${l}" transform="translate(0 -6)"/><rect x="6" y="22" width="52" height="5" fill="#FFE59A"/><path d="M6 24h52v22a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z" fill="${c}"/><rect x="4" y="24" width="56" height="5" rx="2" fill="#FFC23D"/></svg>`;

/** Truhen-SVG (nur feste Farbkonstanten, keine Nutzerdaten). */
export function chestSvg(open, [color, lid], width = 96) {
  const wrap = document.createElement("span");
  wrap.style.display = "inline-flex";
  wrap.innerHTML = (open ? OPEN : CLOSED)(color, lid, width);
  return wrap;
}
