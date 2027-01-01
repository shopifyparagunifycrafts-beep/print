import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import * as db from "../src/lib/db";
import { openDriver, toPostgres, type Driver, type Query } from "../src/lib/store";

function pglite(): Driver {
  const pg = new PGlite();
  const on = (c: Pick<PGlite, "query">) => (async (sql: string, params: unknown[] = []) => (await c.query(toPostgres(sql), params)).rows) as Query;
  return { kind: "postgres", query: on(pg), transaction: (fn) => pg.transaction((tx) => fn(on(tx))) as Promise<never> };
}
async function sqlite() {
  delete process.env.DATABASE_URL;
  process.env.LABEL_DATA_DIR = mkdtempSync(path.join(tmpdir(), "labels-"));
  return openDriver();
}

describe.each([["sqlite", sqlite], ["postgres", async () => pglite()]] as const)("database on %s", (_, open) => {
  it("stores SKUs, templates and POs", async () => {
    db.useDriver(await open());
    const sku = (name: string, code: string) => ({ key: "", sku: "TEST-1", name, channels: { amazon: { code, mrp: "9" } } });
    await db.saveSkus([sku("Spoon", "X1")]);
    await db.saveSkus([sku("", "X2")]);
    expect(await db.listSkus()).toEqual([{ key: "TEST-1", sku: "TEST-1", name: "Spoon", channels: { amazon: { code: "X2", mrp: "9" } } }]);

    const templates = await db.listTemplates();
    expect(templates).toHaveLength(5);
    const id = await db.createTemplate("Mine", "", templates[0].data);
    await db.updateTemplate(id, "Mine 2", "amazon", templates[0].data);
    expect((await db.getTemplate(id))!.name).toBe("Mine 2");
    await expect(db.createTemplate("Mine 2", "", templates[0].data)).rejects.toThrow();

    const line = { rowNo: 2, sku: "TEST-1", qty: "1,200", name: "", code: "", mrp: "" };
    const groups = [{ poNumber: "A1", lines: [line, { ...line, qty: "x" }] }];
    const { created } = await db.createPos("amazon", "po.csv", groups);
    expect((await db.createPos("amazon", "po.csv", groups)).duplicates).toEqual(["A1"]);
    expect((await db.listPos())[0]).toMatchObject({ poNumber: "A1", lineCount: 2, labelCount: 1200 });
    expect((await db.getPo(created[0]))!.lines[0].rowNo).toBe(2);
    await db.deletePo(created[0]);
    await db.deleteSku("TEST-1");
    expect(await db.listPos()).toEqual([]);
    expect(await db.listSkus()).toEqual([]);
  }, 60000);
});
