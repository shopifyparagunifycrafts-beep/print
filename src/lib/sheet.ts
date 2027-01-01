import ExcelJS from "exceljs";
import type { Row } from "./po";

export interface Sheet { name: string; rows: Row[] }
const MAX_ROWS = 10000;

export function parseCsv(text: string): Row[] {
  const clean = text.replace(/^\uFEFF/, "");
  const first = clean.slice(0, clean.indexOf("\n") + 1 || clean.length);
  const sep = first.includes("\t") ? "\t" : first.split(";").length > first.split(",").length ? ";" : ",";
  const rows: Row[] = [];
  let row: Row = [], cell = "", quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value !== "object") return String(value).trim();
  if ("result" in value) return cellText(value.result as ExcelJS.CellValue);
  if ("richText" in value) return value.richText.map((r) => r.text).join("").trim();
  if ("text" in value) return cellText(value.text as ExcelJS.CellValue);
  return "";
}

export async function readSheets(fileName: string, data: Buffer): Promise<Sheet[]> {
  if (/\.(csv|tsv|txt)$/i.test(fileName)) return [{ name: "Sheet1", rows: parseCsv(data.toString("utf8")).slice(0, MAX_ROWS) }];
  if (!/\.xlsx$/i.test(fileName)) throw new Error("Use an .xlsx or .csv file (save old .xls files as .xlsx)");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(data as unknown as ArrayBuffer);
  return book.worksheets.map((sheet) => {
    const rows: Row[] = [];
    for (let r = 1; r <= Math.min(sheet.rowCount, MAX_ROWS); r++) {
      const row = sheet.getRow(r);
      rows.push(Array.from({ length: sheet.columnCount }, (_, c) => cellText(row.getCell(c + 1).value)));
    }
    return { name: sheet.name, rows };
  });
}
