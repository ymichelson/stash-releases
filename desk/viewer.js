// Look at a file on the desk (bug 23 Nov: a PDF on the board only said "PDF" and couldn't be opened).
//   thumbnails  a PDF card shows its real first page: the thumbnail saved with it (made on upload, site/hub/pdfthumb.js),
//               or, for one shared before that, page 1 drawn here from the file (pdf.js, cached per file)
//   viewer      double-click a picture or PDF (on the whiteboard or in Live drops), or select it and press Space:
//               a Quick Look–style sheet over the desk. PDFs show every page (drawn as you scroll), pictures at full
//               size. Esc, Space or a click outside closes it; "Open" opens the file in the browser (the Mac: its default app).
// pdf.js (site/hub/vendor, Apache-2.0) loads only when a PDF is looked at. Nothing here leaves the device.
const PDFJS = "../hub/vendor/pdf-4.10.38.min.js", WORKER = "../hub/vendor/pdf.worker-4.10.38.min.js";

/** "pdf" | "image" | null — what the viewer can show for an item. */
export function viewKind(it) {
  if (!it || it.ready === false) return null;
  const type = String(it.file?.type || ""), name = String(it.title || it.file?.name || it.file?.path || "");
  if (it.kind === "screenshot" || (it.kind === "file" && /^image\//.test(type) && type !== "image/svg+xml")) return it.file?.path ? "image" : null;
  if (it.kind === "file" && (type === "application/pdf" || /\.pdf$/i.test(name))) return it.file?.path ? "pdf" : null;
  return null;
}

let lib = null;
async function pdfjs() {
  if (!lib) lib = import(new URL(PDFJS, import.meta.url).href).then((m) => { m.GlobalWorkerOptions.workerSrc = new URL(WORKER, import.meta.url).href; return m; })
    .catch((e) => { lib = null; throw e; });
  return lib;
}
const docs = new Map();   // file path → Promise<PDFDocumentProxy>
async function openPdf(path, fileUrl) {
  if (!docs.has(path)) {
    const p = (async () => {
      const url = await fileUrl(path); if (!url) throw new Error("no url");
      const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
      const m = await pdfjs();
      return m.getDocument({ data: bytes, isEvalSupported: false }).promise;
    })();
    p.catch(() => docs.delete(path));
    docs.set(path, p);
    if (docs.size > 8) { const [k, old] = docs.entries().next().value; docs.delete(k); old.then((d) => d.destroy(), () => {}); }
  }
  return docs.get(path);
}

const paper = () => getComputedStyle(document.documentElement).getPropertyValue("--white").trim() || "white";
async function drawPage(doc, n, canvas, cssWidth) {
  const page = await doc.getPage(n), base = page.getViewport({ scale: 1 });
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1), scale = (cssWidth / base.width) * dpr;
  const vp = page.getViewport({ scale });
  canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
  canvas.style.aspectRatio = `${base.width} / ${base.height}`;
  const ctx = canvas.getContext("2d"); ctx.fillStyle = paper(); ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
}

/** Page 1 into every `.pdfp[data-pdf]` placeholder under root that has no thumbnail yet (older PDFs). */
export async function fillPdfThumbs(root, fileUrl) {
  for (const el of root.querySelectorAll(".pdfp[data-pdf]:not([data-drawn])")) {
    el.dataset.drawn = "1";
    try {
      const doc = await openPdf(el.dataset.pdf, fileUrl);
      const c = document.createElement("canvas"); c.className = "pdf-page1"; c.setAttribute("aria-hidden", "true");
      await drawPage(doc, 1, c, 240);
      el.prepend(c); el.classList.add("drawn");
    } catch { /* keeps the name card */ }
  }
}

let open = null;
/** The viewer for an item ({ kind, title, file }). → true when it opened. */
export function openViewer(it, { fileUrl, icon, esc, toast }) {
  const kind = viewKind(it); if (!kind) return false;
  open?.close();
  const name = it.title || it.file?.name || (kind === "pdf" ? "PDF" : "Picture");
  const back = document.activeElement;
  const sc = document.createElement("div");
  sc.className = "qv-scrim"; sc.setAttribute("role", "dialog"); sc.setAttribute("aria-modal", "true"); sc.setAttribute("aria-label", name);
  sc.innerHTML = `<div class="qv" tabindex="-1"><header class="qv-bar"><b dir="auto" class="qv-name">${esc(name)}</b><span class="qv-n tab"></span><span class="qv-sp"></span>
    <a class="btn secondary small qv-open" target="_blank" rel="noopener" hidden>${icon("link", "s")}Open</a>
    <button class="iconbtn qv-x" aria-label="Close" title="Close (Esc)">${icon("close", "s")}</button></header>
    <div class="qv-body ${kind}"><p class="qv-wait">${kind === "pdf" ? "Opening the PDF…" : "Opening the picture…"}</p></div></div>`;
  document.body.append(sc);
  const body = sc.querySelector(".qv-body"), count = sc.querySelector(".qv-n"), link = sc.querySelector(".qv-open"), panel = sc.querySelector(".qv");
  requestAnimationFrame(() => { sc.classList.add("open"); panel.focus(); });
  let io = null, closed = false;
  const close = () => {
    if (closed) return; closed = true; open = null; io?.disconnect();
    removeEventListener("keydown", key, true);
    sc.classList.remove("open");
    const done = () => sc.remove();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) done(); else setTimeout(done, 180);
    back?.focus?.({ preventScroll: true });
  };
  const key = (e) => {
    if (e.key === "Escape" || e.code === "Space") { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (kind === "pdf" && (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "PageDown" || e.key === "PageUp")) {
      e.preventDefault(); e.stopPropagation();
      const pages = [...body.querySelectorAll(".qv-page")], top = body.scrollTop + 1;
      const i = pages.findIndex((p) => p.offsetTop + p.offsetHeight > top);
      const to = pages[Math.max(0, Math.min(pages.length - 1, i + (e.key === "ArrowDown" || e.key === "PageDown" ? 1 : -1)))];
      if (to) body.scrollTo({ top: to.offsetTop - 12, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  };
  addEventListener("keydown", key, true);
  sc.addEventListener("pointerdown", (e) => { if (e.target === sc) close(); });
  sc.querySelector(".qv-x").addEventListener("click", close);
  open = { close, kind };

  (async () => {
    const url = await fileUrl(it.file.path);
    if (closed) return;
    if (!url) { body.innerHTML = `<p class="qv-wait">This file isn't available right now.</p>`; return; }
    link.href = url; link.hidden = false;
    if (kind === "image") {
      const img = new Image(); img.alt = name; img.className = "qv-img"; img.decoding = "async";
      img.onload = () => { if (!closed) body.replaceChildren(img); };
      img.onerror = () => { body.innerHTML = `<p class="qv-wait">This picture can't be shown.</p>`; };
      img.src = url;
      return;
    }
    try {
      const doc = await openPdf(it.file.path, fileUrl);
      if (closed) return;
      const n = doc.numPages, width = Math.min(860, body.clientWidth - 48);
      count.textContent = n === 1 ? "1 page" : `${n} pages`;
      body.replaceChildren(...Array.from({ length: n }, (_, i) => {
        const f = document.createElement("figure"); f.className = "qv-page"; f.dataset.page = String(i + 1);
        f.innerHTML = `<canvas aria-label="Page ${i + 1} of ${n}"></canvas><figcaption class="tab">${i + 1}</figcaption>`;
        f.style.width = `${width}px`; return f;
      }));
      // pages are drawn as they come into view (a 200-page PDF never draws 200 pages at once)
      io = new IntersectionObserver((list) => {
        for (const x of list) {
          if (!x.isIntersecting || x.target.dataset.drawn) continue;
          x.target.dataset.drawn = "1";
          drawPage(doc, +x.target.dataset.page, x.target.querySelector("canvas"), width).then(() => x.target.classList.add("drawn"), () => {});
        }
        const top = body.scrollTop + body.clientHeight / 3;
        const cur = [...body.querySelectorAll(".qv-page")].find((p) => p.offsetTop + p.offsetHeight > top);
        if (cur && n > 1) count.textContent = `Page ${cur.dataset.page} of ${n}`;
      }, { root: body, rootMargin: "600px 0px" });
      body.querySelectorAll(".qv-page").forEach((p) => io.observe(p));
      body.addEventListener("scroll", () => {
        const top = body.scrollTop + body.clientHeight / 3;
        const cur = [...body.querySelectorAll(".qv-page")].find((p) => p.offsetTop + p.offsetHeight > top);
        if (cur && n > 1) count.textContent = `Page ${cur.dataset.page} of ${n}`;
      }, { passive: true });
    } catch {
      if (!closed) body.innerHTML = `<p class="qv-wait">This PDF can't be shown here. Use Open to see it.</p>`;
      toast?.("Couldn't open the PDF");
    }
  })();
  return true;
}

export const viewerOpen = () => !!open;
