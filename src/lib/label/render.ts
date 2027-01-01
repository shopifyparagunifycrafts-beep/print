import type { Element, Fields, Template, TextEl } from "../types";
import { fill } from "./fields";
import { linearBars, mmToDots, qrRects } from "./geometry";

export interface Problem { elementId: string; message: string; blocking: boolean }
type Ctx = CanvasRenderingContext2D;
export type Images = Map<string, CanvasImageSource & { width: number; height: number }>;

const fontOf = (px: number, font: string, bold: boolean, italic: boolean) =>
  `${italic ? "italic " : ""}${bold ? "bold " : ""}${px}px "${font}", sans-serif`;

function wrapLines(ctx: Ctx, text: string, width: number, wrap: boolean): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    if (!wrap) { lines.push(para); continue; }
    let line = "";
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > width) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

function drawText(ctx: Ctx, el: TextEl, text: string, w: number, h: number, dpi: number): string | undefined {
  let px = (el.sizePt * dpi) / 72;
  const minPx = (4 * dpi) / 72;
  let lines: string[] = [];
  let fits = false;
  for (;;) {
    ctx.font = fontOf(px, el.font, el.bold, el.italic);
    lines = wrapLines(ctx, text, w, el.wrap);
    fits = lines.length * px * 1.15 <= h + 1 && lines.every((l) => ctx.measureText(l).width <= w + 1);
    if (fits || !el.shrink || px <= minPx) break;
    px = Math.max(minPx, px - 1);
  }
  if (el.invert) { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, h); }
  ctx.fillStyle = el.invert ? "#fff" : "#000";
  ctx.textBaseline = "middle";
  ctx.textAlign = el.align;
  const lineH = px * 1.15;
  const block = lines.length * lineH;
  const top = el.valign === "top" ? 0 : el.valign === "middle" ? (h - block) / 2 : h - block;
  const x = el.align === "left" ? 0 : el.align === "center" ? w / 2 : w;
  lines.forEach((l, i) => ctx.fillText(l, x, top + lineH * (i + 0.5)));
  return fits ? undefined : `Text "${text.slice(0, 30)}" is cut off`;
}

function drawElement(ctx: Ctx, el: Element, fields: Fields, w: number, h: number, dpi: number, images: Images, problems: Problem[]) {
  const problem = (message: string, blocking = true) => problems.push({ elementId: el.id, message, blocking });
  const resolve = (source: string) => {
    const r = fill(source, fields);
    if (r.missing.length) problem(`Missing ${r.missing.join(", ")}`);
    return r;
  };
  ctx.fillStyle = "#000";
  switch (el.type) {
    case "text": {
      const r = resolve(el.text);
      const cut = drawText(ctx, el, r.text, w, h, dpi);
      if (cut) problem(cut, false);
      break;
    }
    case "barcode": {
      const r = resolve(el.value);
      if (r.missing.length) return;
      const px = (el.textSizePt * dpi) / 72;
      const textH = el.showText ? Math.round(px * 1.2) : 0;
      try {
        const bars = linearBars(el.symbology, r.text, w, h - textH, dpi);
        bars.rects.forEach((b) => ctx.fillRect(b.x, b.y, b.w, b.h));
        if (bars.warning) problem(bars.warning, false);
      } catch (e) {
        return void problem(e instanceof Error ? e.message.replace(/^bwipp\.\S+: /, "") : String(e));
      }
      if (el.showText) {
        ctx.font = fontOf(px, "Arial", false, false);
        ctx.textAlign = "center"; ctx.textBaseline = "bottom";
        ctx.fillText(r.text, w / 2, h);
      }
      break;
    }
    case "qr": {
      const r = resolve(el.value);
      if (r.missing.length) return;
      try { qrRects(r.text, w, h).rects.forEach((b) => ctx.fillRect(b.x, b.y, b.w, b.h)); }
      catch (e) { problem(e instanceof Error ? e.message : String(e)); }
      break;
    }
    case "image": {
      const img = images.get(el.src);
      if (!img) return void problem("Image is not loaded");
      const scale = Math.min(w / img.width, h / img.height);
      ctx.drawImage(img, (w - img.width * scale) / 2, (h - img.height * scale) / 2, img.width * scale, img.height * scale);
      break;
    }
    case "line": ctx.fillRect(0, 0, w, h); break;
    case "box": {
      const t = Math.max(1, mmToDots(el.thickness, dpi));
      ctx.fillRect(0, 0, w, t); ctx.fillRect(0, h - t, w, t); ctx.fillRect(0, 0, t, h); ctx.fillRect(w - t, 0, t, h);
      break;
    }
  }
}

/** Draws one label at the printer's resolution, in pure black and white. */
export function renderLabel(ctx: Ctx, template: Template, fields: Fields, images: Images = new Map()): Problem[] {
  const { dpi } = template;
  const width = mmToDots(template.widthMm, dpi);
  const height = mmToDots(template.heightMm, dpi);
  const problems: Problem[] = [];
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  for (const el of template.elements) {
    const x = mmToDots(el.x, dpi), y = mmToDots(el.y, dpi);
    const bw = Math.max(1, mmToDots(el.w, dpi)), bh = Math.max(1, mmToDots(el.h, dpi));
    const sideways = el.rotation === 90 || el.rotation === 270;
    const w = sideways ? bh : bw, h = sideways ? bw : bh;
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, bw, bh); ctx.clip();
    if (el.rotation === 0) ctx.translate(x, y);
    else if (el.rotation === 90) ctx.translate(x + bw, y);
    else if (el.rotation === 180) ctx.translate(x + bw, y + bh);
    else ctx.translate(x, y + bh);
    ctx.rotate((el.rotation * Math.PI) / 180);
    drawElement(ctx, el, fields, w, h, dpi, images, problems);
    ctx.restore();
    if (el.x < 0 || el.y < 0 || el.x + el.w > template.widthMm + 0.01 || el.y + el.h > template.heightMm + 0.01)
      problems.push({ elementId: el.id, message: "An object goes outside the label", blocking: false });
  }
  const pixels = ctx.getImageData(0, 0, width, height);
  const d = pixels.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114 < 150 ? 0 : 255;
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  return problems;
}
