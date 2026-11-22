// A small, read-only .zip reader for WhatsApp's "Export chat" (chatimport.js): the central directory, then each entry
// only when it's asked for, inflated with the browser's own DecompressionStream("deflate-raw") — no library, nothing
// leaves the device. Stored (0) and deflated (8) entries, Zip64 sizes; no encryption (WhatsApp never encrypts exports).

const u16 = (v, o) => v.getUint16(o, true), u32 = (v, o) => v.getUint32(o, true);
const u64 = (v, o) => Number(v.getBigUint64(o, true));

/** @param {Blob} blob → [{ name, size, packed, method, read(): Promise<Blob>, text(): Promise<string> }] (folders left out) */
export async function readZip(blob) {
  const tailLen = Math.min(blob.size, 65557 + 20);
  const tail = new DataView(await blob.slice(blob.size - tailLen).arrayBuffer());
  let eocd = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) if (u32(tail, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw Object.assign(new Error("not a zip"), { code: "not_zip" });
  let count = u16(tail, eocd + 10), cdSize = u32(tail, eocd + 12), cdOff = u32(tail, eocd + 16);
  if (cdOff === 0xffffffff || count === 0xffff) {   // Zip64: the locator sits just before the end record
    const loc = eocd - 20;
    if (loc >= 0 && u32(tail, loc) === 0x07064b50) {
      const rec = new DataView(await blob.slice(u64(tail, loc + 8), u64(tail, loc + 8) + 56).arrayBuffer());
      count = u64(rec, 32); cdSize = u64(rec, 40); cdOff = u64(rec, 48);
    }
  }
  const cd = new DataView(await blob.slice(cdOff, cdOff + cdSize).arrayBuffer());
  const out = [];
  for (let p = 0, n = 0; n < count && p + 46 <= cd.byteLength; n++) {
    if (u32(cd, p) !== 0x02014b50) break;
    const flags = u16(cd, p + 8), method = u16(cd, p + 10);
    let packed = u32(cd, p + 20), size = u32(cd, p + 24), local = u32(cd, p + 42);
    const nameLen = u16(cd, p + 28), extraLen = u16(cd, p + 30), commentLen = u16(cd, p + 32);
    const nameBytes = new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen);
    const name = new TextDecoder(flags & 0x800 ? "utf-8" : "utf-8").decode(nameBytes);   // WhatsApp writes UTF-8 names
    for (let e = p + 46 + nameLen, end = e + extraLen; e + 4 <= end;) {   // Zip64 extra field: the 0xffffffff values, in order
      const id = u16(cd, e), len = u16(cd, e + 2); let q = e + 4;
      if (id === 0x0001) {
        if (size === 0xffffffff) { size = u64(cd, q); q += 8; }
        if (packed === 0xffffffff) { packed = u64(cd, q); q += 8; }
        if (local === 0xffffffff) { local = u64(cd, q); }
      }
      e += 4 + len;
    }
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith("/") || name.startsWith("__MACOSX/") || /(^|\/)\._/.test(name)) continue;
    const read = async () => {
      const h = new DataView(await blob.slice(local, local + 30).arrayBuffer());
      if (u32(h, 0) !== 0x04034b50) throw new Error("broken zip entry");
      const start = local + 30 + u16(h, 26) + u16(h, 28);
      const raw = blob.slice(start, start + packed);
      if (method === 0) return raw;
      if (method !== 8) throw Object.assign(new Error("unsupported zip method"), { code: "zip_method" });
      return new Response(raw.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob();
    };
    out.push({ name, size, packed, method, read, text: async () => (await read()).text() });
  }
  return out;
}

/** The chat inside an export: "_chat.txt" (iPhone) or "WhatsApp Chat with ….txt" (Android), else the biggest .txt. */
export function findChat(entries) {
  const txt = entries.filter(e => /\.txt$/i.test(e.name));
  return txt.find(e => /(^|\/)_chat\.txt$/i.test(e.name))
      ?? txt.find(e => /(whatsapp|וואטסאפ|צ'אט|שיחת)/i.test(e.name.split("/").pop()))
      ?? txt.sort((a, b) => b.size - a.size)[0] ?? null;
}
