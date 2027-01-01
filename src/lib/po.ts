import { monthYear } from "./label/fields";
import type { Channel, Fields, Sku } from "./types";

export type Cell = string;
export type Row = Cell[];

/** One spelling per SKU: case, spaces, trailing dots, "(K-10)" notes and a "-FG" ending are ignored. */
export const skuKey = (sku: string) =>
  sku.toUpperCase().replace(/\([^)]*\)\s*$/, "").replace(/\s+/g, "").replace(/\.+$/, "").replace(/-FG$/, "");

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export const PO_COLUMNS = {
  sku: ["sku", "sellersku", "merchantsku", "skucode", "vendorsku", "msku", "itemsku"],
  qty: ["quantity", "qty", "orderqty", "orderedqty", "quantityordered", "poqty", "unitsordered", "units", "shipped"],
  po: ["ponumber", "pono", "po", "purchaseorder", "purchaseordernumber", "stonumber", "stono", "shipmentid", "poid"],
  name: ["productname", "name", "title", "itemname", "description", "productdescription"],
  code: ["fnsku", "upc", "ean", "barcode"],
  mrp: ["mrp", "maximumretailprice"],
} as const;
export type PoColumn = keyof typeof PO_COLUMNS;
export type PoMap = Partial<Record<PoColumn, number>>;

export function guessHeaderRow(rows: Row[], wanted: readonly (readonly string[])[]): number {
  let best = 0, bestScore = 0;
  rows.slice(0, 25).forEach((row, i) => {
    const cells = row.map(norm);
    const score = wanted.filter((names) => cells.some((c) => names.includes(c))).length;
    if (score > bestScore) { best = i; bestScore = score; }
  });
  return best;
}

export function guessPoMap(header: Row): PoMap {
  const cells = header.map(norm);
  const map: PoMap = {};
  for (const [field, names] of Object.entries(PO_COLUMNS) as [PoColumn, readonly string[]][]) {
    for (const name of names) {
      const i = cells.indexOf(name);
      if (i >= 0) { map[field] = i; break; }
    }
  }
  return map;
}

export interface SkuMap { sku?: number; name?: number; amazonCode?: number; amazonMrp?: number; blinkitCode?: number; blinkitMrp?: number }

/** An "MRP" column belongs to whichever code column (FNSKU or UPC) was last seen on its left. */
export function guessSkuMap(header: Row): SkuMap {
  const map: SkuMap = {};
  let last: "amazon" | "blinkit" = "amazon";
  header.map(norm).forEach((c, i) => {
    if (PO_COLUMNS.sku.includes(c as never)) map.sku ??= i;
    else if (PO_COLUMNS.name.includes(c as never)) map.name ??= i;
    else if (c === "fnsku" || c === "amazoncode") { map.amazonCode ??= i; last = "amazon"; }
    else if (c === "upc" || c === "blinkitcode" || c === "ean") { map.blinkitCode ??= i; last = "blinkit"; }
    else if (c === "mrp" || c === "maximumretailprice" || c === "amazonmrp" || c === "blinkitmrp") {
      const who = c.startsWith("amazon") ? "amazon" : c.startsWith("blinkit") ? "blinkit" : last;
      map[`${who}Mrp`] ??= i;
    }
  });
  return map;
}

const at = (row: Row, i?: number) => (i === undefined || i < 0 ? "" : (row[i] ?? "").trim());

/** Turns mapped sheet rows into SKUs. Blank cells never erase; differing repeats are reported, first one wins. */
export function rowsToSkus(rows: Row[], map: SkuMap): { skus: Sku[]; conflicts: string[] } {
  const found = new Map<string, Sku>();
  const conflicts: string[] = [];
  for (const row of rows) {
    const sku = at(row, map.sku);
    const key = skuKey(sku);
    if (!key || key === "SKU") continue;
    const item = found.get(key) ?? { key, sku, name: "", channels: {} };
    item.name ||= at(row, map.name);
    for (const channel of ["amazon", "blinkit"] as const) {
      const next = { code: at(row, map[`${channel}Code`]), mrp: at(row, map[`${channel}Mrp`]) };
      if (!next.code && !next.mrp) continue;
      const current = item.channels[channel] ?? { code: "", mrp: "" };
      for (const f of ["code", "mrp"] as const) {
        if (current[f] && next[f] && current[f] !== next[f])
          conflicts.push(`${sku}: two different ${channel} ${f} values (${current[f]} and ${next[f]}); kept ${current[f]}`);
        else current[f] ||= next[f];
      }
      item.channels[channel] = current;
    }
    found.set(key, item);
  }
  return { skus: [...found.values()], conflicts };
}

export interface LineInput { sku: string; qty: string; name: string; code: string; mrp: string }
export interface PoGroup { poNumber: string; lines: (LineInput & { rowNo: number })[] }

export function rowsToPos(rows: Row[], map: PoMap, fallbackPo: string, firstRowNo: number): PoGroup[] {
  const groups = new Map<string, PoGroup>();
  rows.forEach((row, i) => {
    const line = { rowNo: firstRowNo + i, sku: at(row, map.sku), qty: at(row, map.qty), name: at(row, map.name), code: at(row, map.code), mrp: at(row, map.mrp) };
    // Rows with neither a SKU nor a code are blank or total rows.
    if (!line.sku && !line.code) return;
    const poNumber = at(row, map.po) || fallbackPo.trim();
    const group = groups.get(poNumber) ?? { poNumber, lines: [] };
    group.lines.push(line);
    groups.set(poNumber, group);
  });
  return [...groups.values()];
}

export const MAX_QTY = 20000;

export interface Resolved { fields: Fields; qty: number; errors: string[]; warnings: string[] }

export function resolveLine(line: LineInput, channel: Channel, poNumber: string, skus: Map<string, Sku>, byCode: Map<string, Sku>): Resolved {
  const errors: string[] = [], warnings: string[] = [];
  const master = line.sku ? skus.get(skuKey(line.sku)) : byCode.get(`${channel}:${line.code}`);
  if (!master) warnings.push("SKU is not in the SKU master");
  const stored = master?.channels[channel];
  const qtyText = line.qty.replace(/,/g, "");
  const qty = /^\d+(\.0+)?$/.test(qtyText) ? Number(qtyText) : NaN;
  if (!(qty >= 1)) errors.push(`Quantity "${line.qty}" is not a whole number above 0`);
  else if (qty > MAX_QTY) errors.push(`Quantity ${qty} is above the ${MAX_QTY} limit`);
  if (line.code && stored?.code && line.code !== stored.code) errors.push(`PO code ${line.code} differs from SKU master ${stored.code}`);
  if (line.mrp && stored?.mrp && Number(line.mrp) !== Number(stored.mrp)) warnings.push(`PO MRP ${line.mrp} differs from SKU master ${stored.mrp}; PO value is used`);
  const sku = line.sku || master?.sku || "";
  const fields: Fields = {
    sku, name: line.name || master?.name || "", code: line.code || stored?.code || "", mrp: line.mrp || stored?.mrp || "",
    channel: channel === "other" ? "" : channel[0].toUpperCase() + channel.slice(1),
    po: poNumber, qty: String(qty || ""), monthyear: monthYear(),
  };
  return { fields, qty: qty >= 1 && qty <= MAX_QTY ? qty : 0, errors, warnings };
}
