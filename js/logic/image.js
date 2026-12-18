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
