import bwipjs from "bwip-js";
import type { Symbology } from "../types";

export const mmToDots = (mm: number, dpi: number) => Math.round((mm * dpi) / 25.4);
export interface Rect { x: number; y: number; w: number; h: number }
/** Below this bar width handheld scanners start to struggle. */
export const MIN_MODULE_MM = 0.25;

export interface Bars { rects: Rect[]; moduleDots: number; warning?: string }

/** Bars as whole printer dots, centred in a box of boxW x boxH dots, with quiet zones inside the box. */
export function linearBars(symbology: Symbology, value: string, boxW: number, boxH: number, dpi: number): Bars {
  if (!value) throw new Error("Barcode value is empty");
  const out = bwipjs.raw({ bcid: symbology, text: value }) as unknown as { sbs: number[] }[];
  const widths = out[0].sbs;
  const total = widths.reduce((a, b) => a + b, 0);
  const quiet = symbology === "code128" ? 10 : 11;
  const moduleDots = Math.floor(boxW / (total + quiet * 2));
  if (moduleDots < 1) throw new Error(`Barcode "${value}" does not fit: make it wider`);
  const left = Math.floor((boxW - total * moduleDots) / 2);
  const rects: Rect[] = [];
  let x = left;
  widths.forEach((width, i) => {
    const w = width * moduleDots;
    if (i % 2 === 0 && w > 0) rects.push({ x, y: 0, w, h: boxH });
    x += w;
  });
  const moduleMm = (moduleDots * 25.4) / dpi;
  const warning = moduleMm < MIN_MODULE_MM - 0.001
    ? `Barcode bars are ${moduleMm.toFixed(3)} mm wide; widen it so it scans reliably` : undefined;
  return { rects, moduleDots, warning };
}

export function qrRects(value: string, boxW: number, boxH: number): Bars {
  if (!value) throw new Error("QR value is empty");
  const [{ pixs, pixx, pixy }] = bwipjs.raw({ bcid: "qrcode", text: value }) as unknown as { pixs: number[]; pixx: number; pixy: number }[];
  const quiet = 2;
  const moduleDots = Math.floor(Math.min(boxW / (pixx + quiet * 2), boxH / (pixy + quiet * 2)));
  if (moduleDots < 1) throw new Error("QR code does not fit: make it larger");
  const left = Math.floor((boxW - pixx * moduleDots) / 2);
  const top = Math.floor((boxH - pixy * moduleDots) / 2);
  const rects: Rect[] = [];
  pixs.forEach((on, i) => {
    if (on) rects.push({ x: left + (i % pixx) * moduleDots, y: top + Math.floor(i / pixx) * moduleDots, w: moduleDots, h: moduleDots });
  });
  return { rects, moduleDots };
}
