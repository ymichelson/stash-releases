// The image pipeline on the device, before anything is uploaded (REALTIME-ARCHITECTURE.md §5).
// Decode → redraw on a canvas: that drops EXIF (location, camera, time) by construction → resize to ≤ 2560 px on
// the long side → JPEG 0.85 (a small PNG screenshot stays PNG: sharper text, often smaller) + a 480 px thumbnail.
// The storage rules on the server are the hard limit (type, 50 MB); this keeps uploads small and private.

export const LIMITS = { rawMax: 50 * 1024 * 1024, long: 2560, thumb: 480, quality: 0.85, keepPngUnder: 1.5 * 1024 * 1024 };
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"];

/** Size that fits in `max` on the long side, never upscaled. */
export function fit(w, h, max) { const k = Math.min(1, max / Math.max(w, h)); return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }; }

/** A safe file name: letters, digits, dot, dash; the extension matches what we upload. */
export function safeName(name, type) {
  const ext = type === "image/png" ? "png" : "jpg";
  const base = String(name || "photo").replace(/\.[^.]*$/, "").normalize("NFKD").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "photo";
  return `${base}.${ext}`;
}

/** File/Blob → { blob, thumb, type, name, width, height } ready to upload. Throws { code } for what we refuse. */
export async function prepareImage(file, { name } = {}) {
  if (!file || !IMAGE_TYPES.includes(file.type) && !/^image\//.test(file.type)) throw Object.assign(new Error("Not a picture"), { code: "bad_type" });
  if (file.size > LIMITS.rawMax) throw Object.assign(new Error("Too big (over 50 MB)"), { code: "too_big" });
  const bmp = await decode(file);
  const size = fit(bmp.width, bmp.height, LIMITS.long);
  const keepPng = file.type === "image/png" && file.size <= LIMITS.keepPngUnder && size.w === bmp.width;
  const type = keepPng ? "image/png" : "image/jpeg";
  const blob = await draw(bmp, size, type, LIMITS.quality);
  const t = fit(bmp.width, bmp.height, LIMITS.thumb);
  const thumb = await draw(bmp, t, "image/jpeg", 0.8);
  bmp.close?.();
  return { blob, thumb, type, name: safeName(name || file.name, type), width: size.w, height: size.h };
}

async function decode(file) {
  if (typeof createImageBitmap === "function") {
    try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { /* Safari HEIC etc.: fall back */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.decoding = "async"; img.src = url; await img.decode();
    return { width: img.naturalWidth, height: img.naturalHeight, source: img, close() {} };
  } catch { throw Object.assign(new Error("Can't read this picture"), { code: "bad_type" }); }
  finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

function draw(bmp, { w, h }, type, q) {
  const c = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
  const g = c.getContext("2d");
  if (type === "image/jpeg") { g.fillStyle = "white"; g.fillRect(0, 0, w, h); }   // transparent PNG → white, not black
  g.imageSmoothingQuality = "high";
  g.drawImage(bmp.source || bmp, 0, 0, w, h);
  if (c.convertToBlob) return c.convertToBlob({ type, quality: q });
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("encode failed"))), type, q));
}
