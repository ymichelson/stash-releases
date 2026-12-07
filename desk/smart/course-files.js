// Where the lecture map finds the course's own material (J23; context.js does the thinking): the syllabus and this
// week's slides, as the class already shares files — no new upload screen, nothing new on the server.
//   the slides    a PDF or PowerPoint dropped into THIS lecture (Live drops), else the newest one pinned on the class
//                 whiteboard whose name says slides ("Lecture 2 slides.pdf", "week3.pptx", "מצגת שיעור 4.pdf" …)
//   the syllabus  a PDF/Word/text file pinned on the class whiteboard named syllabus / course outline / סילבוס
//   a practice    "Play a practice lecture" brings its own (practice-lectures.js `context`)
// Every device reads the same files the same way (pdf.js from site/hub/vendor, the hub's PowerPoint/zip reader), so
// everyone gets the same board. Read on the device; nothing is sent anywhere. Cached per file.
import { courseContext, pptxText } from "./context.js";

const SLIDES = /slide|deck|lecture|lec[\s_-]?\d|week|session|class[\s_-]?\d|chapter|\.pptx?$|מצגת|שקפ|הרצאה|שיעור|פרק/i;
const SYLLABUS = /syllab|course[\s_-]?outline|outline|סילבוס|תוכנית הקורס|סילבוס/i;
const PDFJS = "../../hub/vendor/pdf-4.10.38.min.js", WORKER = "../../hub/vendor/pdf.worker-4.10.38.min.js";
const cache = new Map();   // file path → Promise<string[] | string | null>

const nameOf = (it) => String(it?.title || it?.file?.name || it?.file?.path || "");
const isPdf = (it) => /pdf/i.test(it?.file?.type || "") || /\.pdf$/i.test(nameOf(it));
const isPptx = (it) => /presentationml/i.test(it?.file?.type || "") || /\.pptx$/i.test(nameOf(it));
const isText = (it) => /^text\//i.test(it?.file?.type || "") || /\.(txt|md)$/i.test(nameOf(it)) || (it?.kind === "note" && SYLLABUS.test(it.title || ""));

/** One page per string from a PDF's bytes (the hub's line rules, site/hub/pdftext.js). */
export async function pdfPages(bytes, { lib, worker, maxPages = 80 } = {}) {
  const { PDFText } = await import("../../hub/pdftext.js");
  const pdfjs = lib ?? await import(new URL(PDFJS, import.meta.url).href);
  pdfjs.GlobalWorkerOptions.workerSrc = worker ?? new URL(WORKER, import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, disableFontFace: true, useSystemFonts: false }).promise;
  const out = [];
  for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) out.push(PDFText.lines((await (await doc.getPage(n)).getTextContent()).items));
  await doc.destroy();
  return out;
}

async function read(it, fileUrl) {
  const path = it?.file?.path; if (!path && !it?.body) return null;
  const key = path || `note:${it.item_id}`;
  if (!cache.has(key)) cache.set(key, (async () => {
    if (!path) return String(it.body || "");
    const url = await fileUrl(path); if (!url) return null;
    const blob = await (await fetch(url)).blob();
    if (isPdf(it)) return pdfPages(await blob.arrayBuffer());
    if (isPptx(it)) { const { readZip } = await import("../../hub/unzip.js"); return pptxText(await readZip(blob)); }
    if (isText(it)) return blob.text();
    return null;
  })().catch(() => null));
  return cache.get(key);
}

/** The class's files the map can read: [{ item, at, where: "lecture" | "board" }] (newest first). */
export function courseFiles(S) {
  const fromLecture = (S.drops || []).filter((d) => d.item && !d.practice).map((d) => ({ item: d.item, at: d.t_ms ?? 0, where: "lecture" }));
  const fromBoard = (S.cv?.C?.objs || []).filter((o) => o.type === "pin" && o.item).map((o) => ({ item: o.item, at: Date.parse(o.item.created_at || 0) || 0, where: "board" }));
  return [...fromLecture, ...fromBoard].filter((f) => isPdf(f.item) || isPptx(f.item) || isText(f.item)).sort((a, b) => b.at - a.at);
}

/**
 * The context for the open lecture, or null when the class has shared neither: { key, ctx }. `key` changes when the
 * material does (the board then starts its slide-following again). `fileUrl(path)` = the desk's file link.
 */
export async function findContext(S, { fileUrl, title = "", practice = null } = {}) {
  if (practice) return { key: `practice:${practice.id || title}`, ctx: courseContext({ ...practice, title }) };
  const files = courseFiles(S);
  const slidesF = files.find((f) => f.where === "lecture" && (isPdf(f.item) || isPptx(f.item)) && !SYLLABUS.test(nameOf(f.item)))
    || files.find((f) => f.where === "board" && (isPdf(f.item) || isPptx(f.item)) && SLIDES.test(nameOf(f.item)) && !SYLLABUS.test(nameOf(f.item)));
  const sylF = files.find((f) => SYLLABUS.test(nameOf(f.item)));
  if (!slidesF && !sylF) return null;
  const [slides, syl] = await Promise.all([slidesF ? read(slidesF.item, fileUrl) : null, sylF ? read(sylF.item, fileUrl) : null]);
  const syllabus = Array.isArray(syl) ? syl.join("\n") : syl || "";
  if (!slides?.length && !syllabus) return null;
  // which week: the lecture's title ("Week 3 …", "Session 2 …", "שיעור 4") or the slides' file name
  const week = Number((`${title} ${slidesF ? nameOf(slidesF.item) : ""}`.match(/(?:week|session|lecture|lec|class|שבוע|שיעור|הרצאה)\s*[-_#]?\s*(\d{1,2})/i) || [])[1]) || null;
  const key = `${slidesF?.item.item_id || "-"}|${sylF?.item.item_id || "-"}|${week}`;
  return { key, ctx: courseContext({ slides: Array.isArray(slides) ? slides : [], syllabus, week, title }), files: { slides: slidesF && nameOf(slidesF.item), syllabus: sylF && nameOf(sylF.item) } };
}

/** Board v2 (smart/v2/prepare.js): this lecture's slide deck as raw pages + when it arrived on the lecture clock (0 = it
 *  was there before class: pinned on the class whiteboard, or dropped before the lecture started). */
export async function slidePages(S, { fileUrl } = {}) {
  const files = courseFiles(S);
  const f = files.find((x) => x.where === "lecture" && (isPdf(x.item) || isPptx(x.item)) && !SYLLABUS.test(nameOf(x.item)))
    || files.find((x) => x.where === "board" && (isPdf(x.item) || isPptx(x.item)) && SLIDES.test(nameOf(x.item)));
  if (!f) return null;
  const pages = await read(f.item, fileUrl);
  if (!Array.isArray(pages) || !pages.length) return null;
  const drop = (S.drops || []).find((d) => d.item?.item_id === f.item.item_id);
  return { key: f.item.item_id, name: nameOf(f.item), pages, at_ms: f.where === "lecture" ? Math.max(0, drop?.anchor?.t_ms ?? drop?.t_ms ?? 0) : 0 };
}
