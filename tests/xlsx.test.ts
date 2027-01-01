import ExcelJS from "exceljs";
import { expect, it } from "vitest";
import { guessSkuMap, rowsToSkus } from "../src/lib/po";
import { readSheets } from "../src/lib/sheet";

it("reads an Excel SKU sheet with numeric codes, blanks and two tabs", async () => {
  const book = new ExcelJS.Workbook();
  book.addWorksheet("FNSKU & MRP").addRows([["SKU", "FNSKU", "MRP", "UPC", "MRP"], ["12APPEMAKER", "X002L3PXMR", 2399, 22025091, 1999], ["100PR", "X0020AFO89", 999]]);
  book.addWorksheet("A-88").addRow(["title"]);
  const sheets = await readSheets("master.xlsx", Buffer.from(await book.xlsx.writeBuffer()));
  expect(sheets.map((s) => s.name)).toEqual(["FNSKU & MRP", "A-88"]);
  const { skus } = rowsToSkus(sheets[0].rows.slice(1), guessSkuMap(sheets[0].rows[0]));
  expect(skus[0].channels.blinkit).toEqual({ code: "22025091", mrp: "1999" });
  expect(skus[1].channels).toEqual({ amazon: { code: "X0020AFO89", mrp: "999" } });
});
