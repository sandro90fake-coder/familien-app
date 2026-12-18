// Nur Browser. Bild verkleinern und als JPEG-Daten-URL (< 150 KB) liefern.
const LIMIT = 150 * 1024;

function load(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("IMAGE_UNREADABLE")); };
    img.src = url;
  });
}

function encode(img, max, quality) {
  const w0 = img.naturalWidth, h0 = img.naturalHeight;
  const k = Math.min(1, max / Math.max(w0, h0));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);   // PNG-Transparenz → weiss
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", quality);
}

export async function resizeToDataUrl(file, max = 600, quality = 0.8) {
  const img = await load(file);
  const tries = [[max, quality], [max, 0.7], [max, 0.6], [max, 0.5], [Math.min(max, 400), 0.5]];
  for (const [m, q] of tries) {
    const url = encode(img, m, q);
    if (url.length <= LIMIT) return url;
  }
  throw new Error("IMAGE_TOO_LARGE");
}

/** Quadratischer Mittelausschnitt: {sx, sy, side} im Quellbild. */
export function squareCrop(w, h) {
  const side = Math.min(w, h);
  return { sx: Math.round((w - side) / 2), sy: Math.round((h - side) / 2), side };
}

/** Foto → quadratisch (Mitte), 320 px, JPEG < 60 KB. Qualität sinkt schrittweise, sonst Error("IMAGE_TOO_LARGE"). */
export async function squarePhotoDataUrl(file, size = 320, limit = 60 * 1024) {
  const img = await load(file);
  const { sx, sy, side } = squareCrop(img.naturalWidth, img.naturalHeight);
  // Grosse Fotos in zwei Schritten verkleinern (erst ≤ 1280 px, dann auf size): vermeidet Treppeneffekte
  let src = img, x0 = sx, y0 = sy, s0 = side;
  if (side > 1280) {
    const mid = document.createElement("canvas");
    mid.width = mid.height = 1280;
    const mctx = mid.getContext("2d");
    mctx.imageSmoothingEnabled = true; mctx.imageSmoothingQuality = "high";
    mctx.fillStyle = "#fff"; mctx.fillRect(0, 0, 1280, 1280);
    mctx.drawImage(img, sx, sy, side, side, 0, 0, 1280, 1280);
    src = mid; x0 = 0; y0 = 0; s0 = 1280;
  }
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, size, size);
  ctx.drawImage(src, x0, y0, s0, s0, 0, 0, size, size);
  for (const q of [0.85, 0.75, 0.65, 0.55, 0.45, 0.35]) {
    const url = c.toDataURL("image/jpeg", q);
    if (url.length <= limit) return url;
  }
  throw new Error("IMAGE_TOO_LARGE");
}
