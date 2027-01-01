export type Channel = "amazon" | "blinkit" | "other";
export const CHANNELS: Channel[] = ["amazon", "blinkit", "other"];

export type Rotation = 0 | 90 | 180 | 270;
export type Symbology = "code128" | "ean13" | "ean8" | "upca";

interface Base { id: string; x: number; y: number; w: number; h: number; rotation: Rotation }
export interface TextEl extends Base {
  type: "text"; text: string; font: string; sizePt: number; bold: boolean; italic: boolean;
  align: "left" | "center" | "right"; valign: "top" | "middle" | "bottom"; wrap: boolean; shrink: boolean; invert: boolean;
}
export interface BarcodeEl extends Base { type: "barcode"; value: string; symbology: Symbology; showText: boolean; textSizePt: number }
export interface QrEl extends Base { type: "qr"; value: string }
export interface ImageEl extends Base { type: "image"; src: string }
export interface LineEl extends Base { type: "line" }
export interface BoxEl extends Base { type: "box"; thickness: number }
export type Element = TextEl | BarcodeEl | QrEl | ImageEl | LineEl | BoxEl;

/** All lengths are millimetres. */
export interface Template {
  widthMm: number; heightMm: number; gapMm: number; marginMm: number;
  columns: number; columnGapMm: number; dpi: 203 | 300; unit: "mm" | "in";
  elements: Element[];
}
export interface TemplateRecord { id: number; name: string; channel: Channel | ""; data: Template; updatedAt: string }

export type Fields = Record<string, string>;
export interface SkuChannel { code: string; mrp: string }
export interface Sku { key: string; sku: string; name: string; channels: Partial<Record<Channel, SkuChannel>> }
export interface PoLine { id: number; rowNo: number; sku: string; qty: string; name: string; code: string; mrp: string }
export interface PoSummary { id: number; poNumber: string; channel: Channel; fileName: string; createdAt: string; lineCount: number; labelCount: number }
