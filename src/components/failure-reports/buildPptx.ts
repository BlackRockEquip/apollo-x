// The PowerPoint layout of the Failure Report Builder (v8), carried over line for line so a report made in Apollo looks exactly
// like one made in the builder: a cover page with the job details, warranty outcome and photo 1; page 2 with the opening remark
// and photo 2; the photo pages (1 to 4 photos per page, description beside each); and the Findings page (comments, REPLACE,
// REPAIR and MISSING). Built in the browser with PptxGenJS, loaded only when a report is made.

import type { PhotoMark, ReportFields, WarrantyValue } from "@/lib/failure-reports/model";
import { HEAD_H, commentsNeedH, listsBlockH, notesNeedH, estLines, findingsAvail, lineH, photoColW, planFindings, planPhotoPages, reportFileName, rowDescBox, rowNeedH } from "@/lib/failure-reports/model";
import { composite, readFile } from "./image";
import { themeOf, type ProfileLike } from "./theme";

export type BuildPhoto = { src: string; w: number; h: number; marks: PhotoMark[]; caption: string; role: "cover" | "intro" | "page" };
export type BuildInput = {
  fields: ReportFields; warranty: WarrantyValue; perPage: number; descHeading: string;
  replace: string[]; repair: string[]; missing: string[]; photos: BuildPhoto[];
};

const C0 = { GREY: "6B7280", LINE: "D9DEE5", LIGHT: "F4F6F8", WHITE: "FFFFFF", INK: "1F2937", GREEN: "16A34A", RED: "DC2626" };
const FONT = "Calibri";
const PW = 190.5, PH = 275.1667, L = 10, R = PW - 10, CW = R - L;
const I = (mm: number) => mm / 25.4;
const fmtDate = (v: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ""); return m ? `${m[3]}/${m[2]}/${m[1]}` : (v || ""); };
const shortMake = (m: string) => (/^(caterpillar|cat)$/i.test((m || "").trim()) ? "CAT" : (m || "").trim());

export { estLines, HEAD_H };

/** Picks a font size so the text fits; trims only if even the smallest size cannot fit. */
export function fitDesc(text: string, wMm: number, hMm: number, maxPt: number, minPt: number) {
  const lh = lineH;
  for (let pt = maxPt; pt >= minPt; pt -= 0.5) if (estLines(text, wMm, pt) * lh(pt) <= hMm) return { pt, text };
  let t = text;
  while (t.length > 10 && estLines(t + "…", wMm, minPt) * lh(minPt) > hMm) t = t.slice(0, Math.floor(t.length * 0.92));
  return { pt: minPt, text: t === text ? t : t.replace(/\s+\S*$/, "") + "…" };
}
const descNeedH = (text: string, wMm: number, pt: number) => estLines(text, wMm, pt) * lineH(pt);

async function photoData(p: BuildPhoto): Promise<string> {
  if (p.marks.length) return composite(p.src, p.w, p.h, p.marks);
  const response = await fetch(p.src, { cache: "force-cache" });
  if (!response.ok) throw new Error("A photo could not be loaded. Refresh the page and try again.");
  return readFile(await response.blob());
}

/* eslint-disable @typescript-eslint/no-explicit-any -- PptxGenJS option objects are built the same loose way the builder does */
/**
 * Lays the report out. With no `deck` it builds the real PowerPoint (PptxGenJS); Print preview passes a recorder with the same
 * methods (addSlide / addShape / addText / addImage / addTable) so the preview is drawn from exactly this layout code.
 */
export async function buildPptx(st: BuildInput, profile: ProfileLike, deck?: () => any) {
  const f = st.fields;
  const PROF = profile, T = themeOf(PROF), LG = T.logo;
  const C = { ...C0, NAVY: T.dark, GOLD: T.accent, GOLDDK: T.accentText, TITLE: T.title, ON_DARK: T.onDark, ON_ACCENT: T.onAccent, NA: T.naFill, NA_T: T.naText };
  const pptx: any = deck ? deck() : new (await import("pptxgenjs")).default();
  pptx.defineLayout({ name: "BRE", width: I(PW), height: I(PH) }); pptx.layout = "BRE";
  pptx.author = PROF.name; pptx.company = PROF.name;
  const job = (f.job || "").trim();
  pptx.title = `Failure Report ${job}` + ((f.make || f.model || f.component) ? " - " + [shortMake(f.make), f.model, f.component].filter(Boolean).join(" ") : "");
  // 2026-11-26: page 1 and page 2 photos are chosen one by one (role cover / intro); the photo pages hold the rest in order.
  const load = async (p: BuildPhoto | undefined) => (p ? { w: p.w, h: p.h, data: await photoData(p), caption: p.caption || "" } : undefined);
  const cover = await load(st.photos.find((p) => p.role === "cover"));
  const introPh = await load(st.photos.find((p) => p.role === "intro"));
  const rest: Array<{ w: number; h: number; data: string; caption: string }> = [];
  for (const p of st.photos.filter((x) => x.role === "page")) rest.push((await load(p))!);
  const per = Math.max(1, Math.min(4, st.perPage || 4));
  const plan = planPhotoPages(rest.map((p) => p.caption), per);
  const photoPages = plan.length;
  // 2026-12-03: text is only shortened when it cannot fit even at the smallest size; the caller is told which, so nothing is cut silently.
  const cut: string[] = [];
  const fit = (label: string, text: string, wMm: number, hMm: number, maxPt: number, minPt: number) => { const r = fitDesc(text, wMm, hMm, maxPt, minPt); if (r.text !== text && !cut.includes(label)) cut.push(label); return r; };
  const fplan = planFindings(f.comments || "", f.notes || "", st.replace, st.repair, st.missing);
  const TOTAL = 1 + 1 + photoPages + fplan.pages.length;
  const mmc = [shortMake(f.make), f.model, f.component].filter(Boolean).join(" ");
  const jobline = [job ? `Job ${job}` : "", mmc].filter(Boolean).join("  ·  ");

  type Slide = any;
  const rect = (s: Slide, x: number, y: number, w: number, h: number, fill?: string | null, line?: string | null, lw?: number, name?: string | null, shape?: any) =>
    s.addShape(shape || pptx.ShapeType.rect, { x: I(x), y: I(y), w: I(w), h: I(h), fill: fill ? { color: fill } : { type: "none" }, line: line ? { color: line, width: lw || 0.75 } : { type: "none" }, ...(name ? { objectName: name } : {}) });
  const txt = (s: Slide, x: number, y: number, w: number, h: number, runs: any, o: { valign?: string; align?: string; wrap?: boolean; extra?: object } = {}) =>
    s.addText(runs, { x: I(x), y: I(y), w: I(w), h: I(h), margin: 0, fontFace: FONT, valign: o.valign || "top", align: o.align || "left", wrap: o.wrap !== false, ...(o.extra || {}) });
  const run = (t: string, o: { size?: number; bold?: boolean; color?: string; br?: boolean; space?: number }) => ({ text: t, options: { fontFace: FONT, fontSize: o.size || 10, bold: !!o.bold, color: o.color || C.INK, breakLine: !!o.br, paraSpaceAfter: o.space || 0 } });
  const cellBorder = { type: "solid", pt: 0.75, color: C.LINE };
  const cell = (t: string, fill: string, size: number, bold: boolean, color: string) => ({ text: t, options: { fill: { color: fill }, fontSize: size, bold, color, fontFace: FONT, valign: "middle", margin: [I(0.3), I(1.8), I(0.3), I(1.8)], border: [cellBorder, cellBorder, cellBorder, cellBorder] } });
  const HEAD = st.descHeading || "DESCRIPTION";
  const descRuns = (text: string, pt: number) => {
    const ls = text.split(/\n/);
    return [run(HEAD, { size: 8.5, bold: true, color: C.GOLDDK, space: 4, br: true }), ...ls.map((l, k) => run(l, { size: pt, color: C.INK, space: 2, br: k < ls.length - 1 }))];
  };
  function descBox(s: Slide, x: number, y: number, w: number, h: number, text: string, pt: number) { rect(s, x, y, w, h, C.LIGHT); rect(s, x, y, 1.5, h, C.GOLD); txt(s, x + 6, y + 3, w - 10, h - 6, descRuns(text, pt)); }
  function underDesc(text: string, w: number, maxH = 42) { if (!text) return 0; return Math.min(maxH, Math.max(16, 6 + HEAD_H + 1 + descNeedH(text, w - 10, 10.5))); }
  const fitIn = (iw: number, ih: number, sw: number, sh: number) => { const s = Math.min(sw / iw, sh / ih); return [iw * s, ih * s]; };
  const img = (s: Slide, data: string, x: number, y: number, w: number, h: number) => s.addImage({ data, x: I(x), y: I(y), w: I(w), h: I(h) });

  // Header geometry: logo beside a 25pt "FAILURE REPORT"; wide logos shrink (and the doc table narrows) so nothing collides.
  const LAR = LG ? LG.ar : 1.4, TITLE_W = 62;
  let TBW = 66, TBC = [40, 26], TBF = 7;
  if (19 * LAR > R - TBW - 1 - 2 - TITLE_W - 4 - L) { TBW = 58; TBC = [36, 22]; TBF = 6.5; }
  const LH = Math.min(19, (R - TBW - 1 - 2 - TITLE_W - 4 - L) / LAR), LW = LH * LAR;
  const FOOT = (PROF.footer || `${PROF.name} | Failure Report`).split("|");
  function chrome(s: Slide, n: number, section: string, sub: boolean) {
    if (T.band) { rect(s, 0, 0, PW, 28.3, C.NAVY); rect(s, 0, 28.3, PW, 0.8, C.GOLD); }
    else { rect(s, 0, 0, PW, 2.6, C.NAVY); rect(s, 0, 2.6, PW, 0.7, C.GOLD); }
    if (LG) img(s, LG.data, L, 6 + (19 - LH) / 2, LW, LH);
    const tx = L + LW + 4, tw = R - TBW - 1 - tx - 2;
    const tc = T.band ? C.ON_DARK : C.TITLE;
    if (sub) {
      txt(s, tx, 5.5, tw, 9.5, [run("FAILURE REPORT", { size: 21, bold: true, color: tc })], { valign: "middle", wrap: false });
      txt(s, tx, 15.3, tw, 5, [run(section.toUpperCase(), { size: 8.5, bold: true, color: T.band ? T.accentOnDark : C.GOLDDK })]);
      txt(s, tx, 19.5, tw, 5, [run(jobline, { size: 8, color: T.band ? T.subOnDark : C.GREY })]);
    } else {
      txt(s, tx, 6, tw, 19, [run("FAILURE REPORT", { size: 25, bold: true, color: tc })], { valign: "middle", wrap: false });
    }
    const dc = [["Reference Number", f.doc_no], ["Implementation Date", fmtDate(f.impl_date)], ["Revision / Amendment Number", f.rev_no], ["Revision / Amendment Date", fmtDate(f.rev_date)]];
    s.addTable(dc.map((r) => [cell(r[0], C.LIGHT, TBF, false, C.GREY), cell(r[1] || "", C.WHITE, TBF, true, C.TITLE)]), { x: I(R - TBW), y: I(6.2), colW: TBC.map(I), rowH: I(4.8), w: I(TBW) });
    if (!T.band) rect(s, L, 28.3, CW, 0.8, C.GOLD);
    rect(s, L, PH - 14.5, CW, 0.265, C.LINE);
    txt(s, L, PH - 12.5, 120, 5, [run(FOOT[0].trim(), { size: 8, bold: true, color: C.TITLE }), ...(FOOT.length > 1 ? [run("  |  " + FOOT.slice(1).join("|").trim(), { size: 8, color: C.GREY })] : [])], { valign: "middle" });
    txt(s, R - 40, PH - 12.5, 40, 5, [run(`Page ${n} of ${TOTAL}`, { size: 8, color: C.GREY })], { valign: "middle", align: "right" });
    rect(s, 0, PH - 2.6, PW, 2.6, C.NAVY); rect(s, 0, PH - 3.3, PW, 0.7, C.GOLD);
  }
  function pageTitle(s: Slide, t: string, y = 33) { rect(s, L, y + 0.8, 1.5, 6.6, C.GOLD); txt(s, L + 4, y, 150, 8, [run(t, { size: 15, bold: true, color: C.TITLE })], { valign: "middle" }); }
  function framed(s: Slide, p: { w: number; h: number; data: string }, sx: number, sy: number, sw: number, sh: number) {
    const [w, h] = fitIn(p.w, p.h, sw, sh), x = sx + (sw - w) / 2, y = sy;
    rect(s, x - 1, y - 1, w + 2, h + 2, C.WHITE, C.LINE); img(s, p.data, x, y, w, h); rect(s, x, y + h - 1.2, w, 1.2, C.GOLD);
    return y + h + 1;
  }
  function framedWithDesc(s: Slide, p: { w: number; h: number; data: string; caption: string }, sx: number, sy: number, sw: number, sh: number, maxImgH = Infinity, maxDescH = 42, label = "Photo description") {
    const text = (p.caption || "").trim(), dh = underDesc(text, sw, maxDescH);
    const bottom = framed(s, p, sx, sy, sw, Math.min(maxImgH, sh - (dh ? dh + 4 : 0)));
    if (dh) { const fd = fit(label, text, sw - 10, dh - 6 - HEAD_H, 10.5, 7); descBox(s, sx, bottom + 3, sw, dh, fd.text, fd.pt); }
  }
  function woBlock(s: Slide, x: number, y: number, w: number, h: number, fill: string, label: string, size: number, bold: boolean, color: string, name: string) {
    s.addText(label, { shape: pptx.ShapeType.rect, x: I(x), y: I(y), w: I(w), h: I(h), fill: { color: fill }, line: { color: C.LINE, width: 0.75 }, fontFace: FONT, fontSize: size, bold, color, align: "center", valign: "middle", margin: [0, 2, 0, 2], objectName: name });
  }

  // ---- page 1 cover ----
  let s: Slide = pptx.addSlide(); s.background = { color: "FFFFFF" };
  chrome(s, 1, "Failure Photo Report", false);
  pageTitle(s, "FAILURE PHOTO REPORT");
  txt(s, L + 4, 41.5, 100, 6, [run("Observations & Comments", { size: 11, color: C.GREY })]);
  const wx = R - 63, wy = 33, cw = 21, rh = 6;
  woBlock(s, wx, wy, 63, rh, C.NAVY, "WARRANTY OUTCOME", 8, true, C.ON_DARK, "WO_HEADER");
  const opts: Array<[WarrantyValue, string, string, string]> = [["granted", "GRANTED", C.GREEN, C.WHITE], ["declined", "DECLINED", C.RED, C.WHITE], ["na", "N/A", C.NA, C.NA_T]];
  opts.forEach(([v, lab, fill, fc], k) => { const on = st.warranty === v; woBlock(s, wx + k * cw, wy + rh, cw, rh, on ? fill : C.WHITE, lab, on ? 9 : 8, on, on ? fc : C.GREY, "WO_" + (v === "na" ? "NA" : lab)); });
  const rows = [["Client Name", f.client, "Job Number", f.job], ["Component", f.component, "Serial Number", f.serial], ["Make", f.make, "Model", f.model],
    ["Plant Number", f.plant, "Site", f.site], ["Date of Delivery", fmtDate(f.date_delivery), "Date of Report", fmtDate(f.date_report)], ["Repair Type", f.repair_type, "Artisan", f.artisan]];
  // 2026-11-26: a long value (e.g. a client name on two lines) makes its row taller; work the real row heights out so the company
  // details and the cover photo sit below the table instead of behind it.
  const rowHs = rows.map((r) => Math.max(8.5, Math.max(estLines(r[1] || "", 57.25 - 4, 10.5), estLines(r[3] || "", 57.25 - 4, 10.5), estLines(r[0].toUpperCase(), 28 - 4, 7.5), estLines(r[2].toUpperCase(), 28 - 4, 7.5)) * 4.6 + 1.6));
  const tableEnd = 51 + rowHs.reduce((a, b) => a + b, 0);
  s.addTable(rows.map((r) => r.map((v, j) => (j % 2 === 0 ? cell(v.toUpperCase(), C.LIGHT, 7.5, true, C.GREY) : cell(v || "", C.WHITE, 10.5, true, C.TITLE)))), { x: I(L), y: I(51), colW: [I(28), I(57.25), I(28), I(57.25)], rowH: rowHs.map(I), w: I(170.5) });
  const D = PROF.details;
  const det1 = [PROF.legalName || PROF.name, D.address].filter((x) => (x || "").trim()).join("  ·  ");
  const det2 = [D.phone && "Tel: " + D.phone, D.email, D.website, D.coreg && "Co Reg: " + D.coreg, D.vat && "VAT: " + D.vat, D.extra].filter((x) => (x || "").trim()).join("  ·  ");
  const showDet = PROF.showDetails && !!(det2 || D.address);
  const detY = tableEnd + 1.2, detH = 1 + estLines(det1, CW, 7.5) * 3.3 + estLines(det2, CW, 7) * 3.1;
  if (showDet) txt(s, L, detY, CW, detH, [run(det1, { size: 7.5, bold: true, color: C.TITLE, br: true }), run(det2, { size: 7, color: C.GREY })], { align: "center", valign: "middle" });
  // 2026-11-26, user: "Can the cover image be a little smaller?" - the photo is at most 105 mm high (was up to ~140 mm), centred.
  const coverTop = showDet ? detY + detH + 1.8 : tableEnd + 6;
  if (cover) framedWithDesc(s, cover, L, coverTop, CW, PH - 20 - coverTop, 105, Math.max(42, PH - 20 - coverTop - 30), "Page 1 photo description");

  // ---- page 2 intro ----
  s = pptx.addSlide(); s.background = { color: "FFFFFF" };
  chrome(s, 2, "Component Photo Report", true);
  pageTitle(s, "COMPONENT PHOTO REPORT");
  const intro = (f.intro || "").trim();
  const introCap = introPh ? (PH - 20 - 47) * 0.5 : PH - 20 - 47;
  const introFit = intro ? fit("Opening remark (page 2)", intro, CW - 12, introCap - 10, 13, 7) : { pt: 13, text: "" };
  const ih = intro ? Math.min(introCap, Math.max(28, estLines(introFit.text, CW - 12, introFit.pt) * lineH(introFit.pt) + 10)) : 0;
  if (intro) {
    rect(s, L, 47, CW, ih, C.LIGHT); rect(s, L, 47, 1.5, ih, C.GOLD);
    txt(s, L + 7, 47, CW - 12, ih, introFit.text.split(/\n/).map((l, k, a) => run(l, { size: introFit.pt, color: C.INK, br: k < a.length - 1 })), { valign: "middle" });
  }
  if (introPh) { const top = intro ? 47 + ih + 5 : 46; framedWithDesc(s, introPh, L, top, CW, PH - 20 - top, Infinity, Math.max(42, PH - 20 - top - 30), "Page 2 photo description"); }

  // ---- photo pages ----
  const SW = photoColW(per), DB = rowDescBox(per);
  for (let pg = 0; pg < photoPages; pg++) {
    s = pptx.addSlide(); s.background = { color: "FFFFFF" };
    chrome(s, 3 + pg, "Component Photo Report", true);
    plan[pg].forEach(({ index, y, h: CH }) => {
      const p = rest[index];
      const text = (p.caption || "").trim();
      if (per === 1 || (plan[pg].length === 1 && rowNeedH(text, per) > CH)) { // one big photo, description directly under it (also used for a description too long to sit beside the photo); card hugs the content. The photo shrinks for a long description.
        const dh = text ? Math.min(CH - 6 - 3 - 60, Math.max(18, 6 + HEAD_H + 1 + descNeedH(text, CW - 18, 11))) : 0;
        const sx = L + 4, sy = y + 3, sw = CW - 7, maxH = CH - 6 - (dh ? dh + 3 : 0);
        const [w, h] = fitIn(p.w, p.h, sw, maxH), cardH = 3 + h + (dh ? 3 + dh : 0) + 3;
        rect(s, L, y, CW, cardH, C.WHITE, C.LINE); rect(s, L, y, 1.5, cardH, C.GOLD);
        rect(s, sx, sy, sw, h, C.LIGHT); img(s, p.data, sx + (sw - w) / 2, sy, w, h);
        if (dh) { const yy = sy + h + 3; rect(s, sx, yy, sw, 0.265, C.LINE); const fd = fit(`Photo ${index + 1} description`, text, sw - 8, dh - 4 - HEAD_H, 11, 7); txt(s, sx + 4, yy + 3, sw - 8, dh - 4, descRuns(fd.text, fd.pt)); }
        return;
      }
      rect(s, L, y, CW, CH, C.WHITE, C.LINE); rect(s, L, y, 1.5, CH, C.GOLD);
      // the photo stays a sensible size in a tall row (no taller than an even row would allow, or the photo's own shape)
      const sx = L + 4, sy = y + 2.5, sh = CH - 5; rect(s, sx, sy, SW, sh, C.LIGHT);
      const [w, h] = fitIn(p.w, p.h, SW, sh); img(s, p.data, sx + (SW - w) / 2, sy + (sh - h) / 2, w, h);
      if (!text) return; // no description: leave the space clean (no heading or divider)
      const cx = DB.cx; rect(s, cx, y + 4, 0.265, CH - 8, C.LINE);
      const fd = fit(`Photo ${index + 1} description`, text, DB.w, CH - 8 - HEAD_H, 10.5, 7);
      txt(s, cx + 4, y + 4, DB.w, CH - 8, descRuns(fd.text, fd.pt));
    });
  }

  // ---- findings ----
  // 2026-12-03: comments, the lists and the notes flow onto an extra page when they do not fit on one.
  const fStart = TOTAL - fplan.pages.length + 1;
  const findingsSlide = (k: number) => { const sl = pptx.addSlide(); sl.background = { color: "FFFFFF" }; chrome(sl, fStart + k, "Findings", true); s = sl; pageTitle(sl, k ? "FINDINGS (CONTINUED)" : "FINDINGS"); };
  const com = (f.comments || "").trim();
  function commentsBlock(y: number, maxH: number) {
    const fd = fit("Comments", com, CW - 12, maxH - 10 - HEAD_H, fplan.commentsPt, 7);
    const ch = Math.min(maxH, commentsNeedH(fd.text, fd.pt));
    rect(s, L, y, CW, ch, C.LIGHT); rect(s, L, y, 1.5, ch, C.GOLD);
    const cr = [run("COMMENTS", { size: 8.5, bold: true, color: C.GOLDDK, space: 4, br: true })];
    const cl = fd.text.split(/\n/); cl.forEach((l, k) => cr.push(run(l, { size: fd.pt, color: C.INK, br: k < cl.length - 1 })));
    txt(s, L + 7, y, CW - 12, ch, cr, { valign: "middle" });
    return ch;
  }
  function listCard(x: number, y: number, w: number, title: string, items: string[], dry?: boolean) {
    let disp = items.map((v) => (v || "").trim()).filter(Boolean); if (!disp.length) disp = ["", "", ""];
    const step = 6.6; const h0 = (n: number) => 12 + step * n + 4;
    const h = h0(disp.length); if (dry) return h;
    rect(s, x, y, w, h, C.WHITE, C.LINE); rect(s, x, y, w, 10, C.NAVY);
    txt(s, x + 5, y, w - 10, 10, [run(title, { size: 11, bold: true, color: C.ON_DARK })], { valign: "middle" });
    rect(s, x, y + 10, w, 0.9, C.GOLD);
    disp.forEach((it, k) => {
      const yy = y + 14 + step * k;
      if (it) { rect(s, x + 5, yy + 1.9, 1.8, 1.8, C.GOLD, null, 0, null, pptx.ShapeType.ellipse); txt(s, x + 9.5, yy, w - 14, 5.6, [run(it, { size: 10.5, color: C.INK })], { valign: "middle" }); }
      else rect(s, x + 5, yy + 3.2, w - 14, 0.265, C.LINE);
    });
    return h;
  }
  const CWH = (CW - 4) / 2;
  function listsBlock(y0: number) {
    const xR = L + CWH + 4;
    const hRep = listCard(L, y0, CWH, "REPLACE", st.replace, true), hRp = listCard(xR, y0, CWH, "REPAIR", st.repair, true);
    listCard(L, y0, CWH, "REPLACE", st.replace); listCard(xR, y0, CWH, "REPAIR", st.repair);
    const hMiss = listCard(L, y0, CWH, "MISSING", st.missing, true);
    if (hRp <= hRep) listCard(xR, y0 + hRp + 5, CWH, "MISSING", st.missing); else listCard(L, y0 + hRep + 5, CWH, "MISSING", st.missing);
    return hRp <= hRep ? Math.max(hRep, hRp + 5 + hMiss) : Math.max(hRp, hRep + 5 + hMiss);
  }
  // 2026-11-26, user: "on the last page, add a note section that a user can fill in". Notes typed on the report are printed;
  // with none, the box is ruled so notes can be written in by hand. It fills the rest of the page.
  const notes = (f.notes || "").trim();
  function notesBlock(ny: number) {
    const nyEnd = PH - 20;
    if (nyEnd - ny < 18) return;
    const nh = nyEnd - ny;
    rect(s, L, ny, CW, nh, C.WHITE, C.LINE); rect(s, L, ny, CW, 10, C.NAVY);
    txt(s, L + 5, ny, CW - 10, 10, [run("NOTES", { size: 11, bold: true, color: C.ON_DARK })], { valign: "middle" });
    rect(s, L, ny + 10, CW, 0.9, C.GOLD);
    if (notes) {
      const fd = fit("Notes", notes, CW - 12, nh - 17, 11, 7);
      const nl = fd.text.split(/\n/);
      txt(s, L + 6, ny + 14, CW - 12, nh - 17, nl.map((l, k) => run(l, { size: fd.pt, color: C.INK, br: k < nl.length - 1 })));
    } else {
      for (let yy = ny + 19; yy < ny + nh - 3; yy += 7.5) rect(s, L + 5, yy, CW - 10, 0.265, C.LINE);
    }
  }
  fplan.pages.forEach((blocks, k) => {
    findingsSlide(k);
    let y = 47;
    for (const b of blocks) {
      if (b === "comments") { const rest = blocks.filter((x) => x !== "comments"); const others = rest.includes("lists") ? 6 + listsBlockH(st.replace, st.repair, st.missing) : 0; y += commentsBlock(y, findingsAvail - others - (rest.includes("notes") ? 6 + notesNeedH(notes, 8) : 0)) + 6; }
      else if (b === "lists") y += listsBlock(y) + 6;
      else notesBlock(y);
    }
  });
  return { pptx, fileName: reportFileName(job), pages: TOTAL, cut };
}
/* eslint-enable @typescript-eslint/no-explicit-any */
