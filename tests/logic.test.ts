import { createCanvas } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import { readBarcodes } from "zxing-wasm/reader";
import { trialTemplate } from "../src/lib/label/defaults";
import { linearBars, mmToDots } from "../src/lib/label/geometry";
import { renderLabel } from "../src/lib/label/render";
import { guessHeaderRow, guessPoMap, guessSkuMap, PO_COLUMNS, resolveLine, rowsToPos, rowsToSkus, skuKey } from "../src/lib/po";
import { parseCsv } from "../src/lib/sheet";
import type { Sku, Template } from "../src/lib/types";

function render(template: Template, fields: Record<string, string>) {
  const canvas = createCanvas(mmToDots(template.widthMm, template.dpi), mmToDots(template.heightMm, template.dpi));
  const ctx = canvas.getContext("2d") as unknown as CanvasRenderingContext2D;
  const problems = renderLabel(ctx, template, fields);
  return { problems, image: ctx.getImageData(0, 0, canvas.width, canvas.height) };
}
const fields = { sku: "TEST-SPOON", name: "Test Spoon", code: "X002L3PXMR", mrp: "999" };

describe("barcodes on the rendered label", () => {
  for (const dpi of [203, 300] as const) {
    it(`scans a Code 128 at ${dpi} dpi`, async () => {
      const { problems, image } = render({ ...trialTemplate(), dpi }, fields);
      expect(problems).toEqual([]);
      const found = await readBarcodes(image as ImageData, { formats: ["Code128"] });
      expect(found.map((f) => f.text)).toEqual(["X002L3PXMR"]);
    });
  }
  it("scans an 8-digit Blinkit code as Code 128", async () => {
    const found = await readBarcodes(render(trialTemplate(), { ...fields, code: "22025091" }).image as ImageData);
    expect(found.map((f) => f.text)).toContain("22025091");
  });
  it("scans EAN-13 and QR", async () => {
    const t = trialTemplate();
    t.elements = [
      { id: "a", type: "barcode", value: "4006381333931", symbology: "ean13", showText: true, textSizePt: 7, x: 1, y: 1, w: 32, h: 18, rotation: 0 },
      { id: "b", type: "qr", value: "{sku}", x: 33, y: 2, w: 16, h: 16, rotation: 0 },
    ];
    const found = await readBarcodes(render(t, fields).image as ImageData);
    expect(found.map((f) => f.text).sort()).toEqual(["4006381333931", "TEST-SPOON"]);
  });
  it("blocks a missing code and a wrong check digit", () => {
    expect(render(trialTemplate(), { ...fields, code: "" }).problems.some((p) => p.blocking)).toBe(true);
    expect(() => linearBars("ean13", "4006381333930", 300, 100, 203)).toThrow(/check digit/i);
  });
  it("warns when bars get too thin", () => {
    expect(linearBars("code128", "ABCDEFGHIJKLMNOP", 260, 50, 203).warning).toMatch(/widen/);
  });
});

describe("sheets and PO lines", () => {
  const master = parseCsv("SKU,FNSKU,MRP,UPC,MRP\n12APPEMAKER,X002L3PXMR,2399,22025091,1999\n12APPEMAKER.,X002L3PXMR,2399,,\n3BD789-FG,X002GS9PAN,999,,\n");
  const { skus, conflicts } = rowsToSkus(master.slice(1), guessSkuMap(master[0]));
  const byKey = new Map<string, Sku>(skus.map((s) => [s.key, s]));
  const byCode = new Map<string, Sku>(skus.flatMap((s) => Object.entries(s.channels).map(([c, v]) => [`${c}:${v.code}`, s] as [string, Sku])));
  const line = { sku: "12appemaker", qty: "500", name: "", code: "", mrp: "" };

  it("keeps a separate code and MRP per channel and merges spellings", () => {
    expect(skus).toHaveLength(2);
    expect(conflicts).toEqual([]);
    expect(byKey.get("12APPEMAKER")!.channels).toEqual({ amazon: { code: "X002L3PXMR", mrp: "2399" }, blinkit: { code: "22025091", mrp: "1999" } });
    expect(skuKey("20GKADHAI10 (K-10)")).toBe("20GKADHAI10");
  });
  it("resolves a line for its channel", () => {
    const r = resolveLine(line, "blinkit", "P1", byKey, byCode);
    expect(r).toMatchObject({ qty: 500, errors: [], fields: { code: "22025091", mrp: "1999" } });
  });
  it("rejects bad quantities and conflicting codes, finds SKU by code", () => {
    for (const qty of ["", "0", "-5", "2.5", "abc", "999999"]) expect(resolveLine({ ...line, qty }, "amazon", "P1", byKey, byCode).errors).toHaveLength(1);
    expect(resolveLine({ ...line, code: "WRONG" }, "amazon", "P1", byKey, byCode).errors[0]).toMatch(/differs/);
    expect(resolveLine({ ...line, sku: "", code: "X002GS9PAN" }, "amazon", "P1", byKey, byCode).fields.sku).toBe("3BD789-FG");
  });
  it("finds the header below a title and splits by PO number", () => {
    const rows = parseCsv('Purchase orders,,\nPO Number,Seller SKU,Quantity\nA1,TEST-1,"1,200"\nA2,TEST-2,5\n,,\n');
    const header = guessHeaderRow(rows, Object.values(PO_COLUMNS));
    expect(header).toBe(1);
    const groups = rowsToPos(rows.slice(2), guessPoMap(rows[header]), "", 3);
    expect(groups.map((g) => [g.poNumber, g.lines[0].qty])).toEqual([["A1", "1,200"], ["A2", "5"]]);
  });
});
