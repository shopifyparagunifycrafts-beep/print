import type { Element, Template, TextEl } from "../types";

export const newId = () => Math.random().toString(36).slice(2, 10);

export const textEl = (p: Partial<TextEl> & { text: string; x: number; y: number; w: number; h: number }): TextEl => ({
  id: newId(), type: "text", rotation: 0, font: "Arial", sizePt: 7, bold: false, italic: false,
  align: "center", valign: "middle", wrap: false, shrink: true, invert: false, ...p,
});

export function trialTemplate(): Template {
  const elements: Element[] = [
    textEl({ text: "{name?}", x: 2, y: 1, w: 46, h: 5.5, sizePt: 6, wrap: true }),
    { id: newId(), type: "barcode", value: "{code}", symbology: "code128", showText: false, textSizePt: 7, x: 2, y: 7, w: 46, h: 9, rotation: 0 },
    textEl({ text: "{code}", x: 2, y: 16.2, w: 46, h: 2.8, sizePt: 7 }),
    textEl({ text: "{sku}", x: 2, y: 19, w: 46, h: 2.8, sizePt: 7, bold: true }),
    textEl({ text: "MRP ₹{mrp} (incl. of all taxes)", x: 2, y: 21.8, w: 46, h: 2.7, sizePt: 6 }),
  ];
  return { widthMm: 50, heightMm: 25, gapMm: 2, marginMm: 1, columns: 1, columnGapMm: 2, dpi: 203, unit: "mm", elements };
}

const code128 = (x: number, y: number, w: number, h: number): Element =>
  ({ id: newId(), type: "barcode", value: "{code}", symbology: "code128", showText: false, textSizePt: 7, x, y, w, h, rotation: 0 });

/** Starting layouts for the other sizes in use; 50 x 25 mm is trialTemplate(). */
export function sizeTemplates(): [string, Template][] {
  const label = (widthMm: number, heightMm: number, elements: Element[]): Template =>
    ({ ...trialTemplate(), widthMm, heightMm, marginMm: heightMm < 20 ? 0 : 1, elements });
  return [
    ["4 x 6 inch (trial)", label(101.6, 152.4, [
      textEl({ text: "{name?}", x: 6, y: 8, w: 89.6, h: 34, sizePt: 18, wrap: true }),
      code128(6, 50, 89.6, 40),
      textEl({ text: "{code}", x: 6, y: 92, w: 89.6, h: 10, sizePt: 22 }),
      textEl({ text: "{sku}", x: 6, y: 108, w: 89.6, h: 12, sizePt: 26, bold: true }),
      textEl({ text: "MRP ₹{mrp} (incl. of all taxes)", x: 6, y: 124, w: 89.6, h: 9, sizePt: 18 }),
    ])],
    ["70 x 35 mm (trial)", label(70, 35, [
      textEl({ text: "{name?}", x: 3, y: 1.5, w: 64, h: 8, sizePt: 8, wrap: true }),
      code128(3, 10.5, 64, 12),
      textEl({ text: "{code}", x: 3, y: 23, w: 64, h: 3.6, sizePt: 9 }),
      textEl({ text: "{sku}", x: 3, y: 26.8, w: 64, h: 3.8, sizePt: 10, bold: true }),
      textEl({ text: "MRP ₹{mrp} (incl. of all taxes)", x: 3, y: 30.8, w: 64, h: 3.4, sizePt: 8 }),
    ])],
    ["25 x 15 mm (trial)", label(25, 15, [
      code128(0, 0.8, 25, 7),
      textEl({ text: "{code}", x: 0.5, y: 8, w: 24, h: 2.2, sizePt: 5 }),
      textEl({ text: "{sku}", x: 0.5, y: 10.2, w: 24, h: 2.2, sizePt: 5, bold: true }),
      textEl({ text: "MRP ₹{mrp}", x: 0.5, y: 12.4, w: 24, h: 2.2, sizePt: 5 }),
    ])],
  ];
}

export const SIZE_PRESETS: [string, number, number][] = [
  ["4 × 6 in", 101.6, 152.4], ["70 × 35 mm", 70, 35], ["50 × 25 mm", 50, 25], ["25 × 15 mm", 25, 15], ["50 × 50 mm", 50, 50], ["38 × 25 mm", 38, 25], ["100 × 50 mm", 100, 50],
  ["75 × 50 mm", 75, 50], ["100 × 150 mm", 100, 150], ["2 × 1 in", 50.8, 25.4], ["3 × 2 in", 76.2, 50.8],
];
