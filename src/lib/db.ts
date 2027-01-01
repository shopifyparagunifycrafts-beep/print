import { sizeTemplates, trialTemplate } from "./label/defaults";
import { skuKey, type PoGroup } from "./po";
import { openDriver, type Driver, type Query } from "./store";
import type { Channel, PoLine, PoSummary, Sku, Template, TemplateRecord } from "./types";

const TABLES = ["skus", "sku_channel", "templates", "template_versions", "pos", "po_lines", "meta"];

const schema = (id: string) => [
  "CREATE TABLE IF NOT EXISTS skus (key TEXT PRIMARY KEY, sku TEXT NOT NULL, name TEXT NOT NULL DEFAULT '')",
  `CREATE TABLE IF NOT EXISTS sku_channel (sku_key TEXT NOT NULL REFERENCES skus(key) ON DELETE CASCADE, channel TEXT NOT NULL,
    code TEXT NOT NULL DEFAULT '', mrp TEXT NOT NULL DEFAULT '', PRIMARY KEY (sku_key, channel))`,
  `CREATE TABLE IF NOT EXISTS templates (${id}, name TEXT NOT NULL UNIQUE, channel TEXT NOT NULL DEFAULT '', data TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS template_versions (${id}, template_id INTEGER NOT NULL, name TEXT NOT NULL, data TEXT NOT NULL, saved_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS pos (${id}, po_number TEXT NOT NULL, channel TEXT NOT NULL, file_name TEXT NOT NULL,
    created_at TEXT NOT NULL, UNIQUE (channel, po_number))`,
  `CREATE TABLE IF NOT EXISTS po_lines (${id}, po_id INTEGER NOT NULL REFERENCES pos(id) ON DELETE CASCADE,
    row_no INTEGER NOT NULL, sku TEXT NOT NULL, qty TEXT NOT NULL, name TEXT NOT NULL, code TEXT NOT NULL, mrp TEXT NOT NULL)`,
  "CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
];

const now = () => new Date().toISOString();
const store = globalThis as unknown as { labelDb?: Promise<Driver> };

async function prepare(d: Driver): Promise<Driver> {
  const id = d.kind === "postgres" ? "id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY" : "id INTEGER PRIMARY KEY";
  for (const sql of schema(id)) await d.query(sql);
  // Row level security with no policies: Supabase's public API cannot read these tables, the app (owner) can.
  if (d.kind === "postgres") for (const t of TABLES) await d.query(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`);
  // Starting templates are added once per database, so one the user deletes stays deleted.
  await d.transaction(async (q) => {
    if ((await q("SELECT 1 FROM meta WHERE key = 'seeded'")).length) return;
    const add = (name: string, channel: string, data: Template) =>
      q("INSERT INTO templates (name, channel, data, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(name) DO NOTHING", [name, channel, JSON.stringify(data), now()]);
    await add("Amazon FNSKU 50x25 (trial)", "amazon", trialTemplate());
    await add("Blinkit 50x25 (trial)", "blinkit", trialTemplate());
    for (const [name, data] of sizeTemplates()) await add(name, "", data);
    await q("INSERT INTO meta (key, value) VALUES ('seeded', '1') ON CONFLICT(key) DO NOTHING");
  });
  return d;
}

/** Tests pass their own driver; the app opens one on first use. */
export function useDriver(driver: Driver) {
  store.labelDb = prepare(driver);
}

function db(): Promise<Driver> {
  if (!store.labelDb) {
    store.labelDb = openDriver().then(prepare);
    store.labelDb.catch(() => { store.labelDb = undefined; });
  }
  return store.labelDb;
}
const query = (async (sql: string, params?: unknown[]) => (await db()).query(sql, params)) as Query;
const transaction = async <T>(fn: (q: Query) => Promise<T>) => (await db()).transaction(fn);

export async function listSkus(): Promise<Sku[]> {
  const map = new Map<string, Sku>();
  for (const r of await query<Sku>("SELECT key, sku, name FROM skus ORDER BY key"))
    map.set(r.key, { key: r.key, sku: r.sku, name: r.name, channels: {} });
  for (const r of await query<{ sku_key: string; channel: Channel; code: string; mrp: string }>("SELECT sku_key, channel, code, mrp FROM sku_channel"))
    map.get(r.sku_key)!.channels[r.channel] = { code: r.code, mrp: r.mrp };
  return [...map.values()];
}

/** Import keeps existing values where the new cell is blank; a manual edit (replace) stores exactly what is given. */
export function saveSkus(skus: Sku[], replace = false): Promise<number> {
  const keep = (table: string, col: string) => (replace ? `excluded.${col}` : `CASE WHEN excluded.${col} = '' THEN ${table}.${col} ELSE excluded.${col} END`);
  return transaction(async (q) => {
    for (const s of skus) {
      const key = skuKey(s.sku);
      if (!key) continue;
      await q(`INSERT INTO skus (key, sku, name) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET sku = excluded.sku, name = ${keep("skus", "name")}`,
        [key, s.sku.trim(), s.name?.trim() ?? ""]);
      for (const [channel, v] of Object.entries(s.channels))
        await q(`INSERT INTO sku_channel (sku_key, channel, code, mrp) VALUES (?, ?, ?, ?) ON CONFLICT(sku_key, channel) DO UPDATE SET code = ${keep("sku_channel", "code")}, mrp = ${keep("sku_channel", "mrp")}`,
          [key, channel, v.code.trim(), v.mrp.trim()]);
    }
    return skus.length;
  });
}

export const deleteSku = async (key: string) => { await query("DELETE FROM skus WHERE key = ?", [key]); };

type TemplateRow = { id: number; name: string; channel: Channel | ""; data: string; updated_at: string };
const toTemplate = (r: TemplateRow): TemplateRecord => ({ id: r.id, name: r.name, channel: r.channel, data: JSON.parse(r.data), updatedAt: r.updated_at });

export const listTemplates = async () => (await query<TemplateRow>("SELECT * FROM templates ORDER BY name")).map(toTemplate);
export async function getTemplate(id: number) {
  const [r] = await query<TemplateRow>("SELECT * FROM templates WHERE id = ?", [id]);
  return r && toTemplate(r);
}
export async function createTemplate(name: string, channel: string, data: Template): Promise<number> {
  const [r] = await query<{ id: number }>("INSERT INTO templates (name, channel, data, updated_at) VALUES (?, ?, ?, ?) RETURNING id", [name, channel, JSON.stringify(data), now()]);
  return r.id;
}
export async function updateTemplate(id: number, name: string, channel: string, data: Template) {
  await transaction(async (q) => {
    await q("INSERT INTO template_versions (template_id, name, data, saved_at) SELECT id, name, data, ? FROM templates WHERE id = ?", [now(), id]);
    await q("UPDATE templates SET name = ?, channel = ?, data = ?, updated_at = ? WHERE id = ?", [name, channel, JSON.stringify(data), now(), id]);
  });
}
export const deleteTemplate = async (id: number) => { await query("DELETE FROM templates WHERE id = ?", [id]); };

export function createPos(channel: Channel, fileName: string, groups: PoGroup[]): Promise<{ created: number[]; duplicates: string[] }> {
  return transaction(async (q) => {
    const created: number[] = [], duplicates: string[] = [];
    for (const g of groups) {
      if ((await q("SELECT 1 FROM pos WHERE channel = ? AND po_number = ?", [channel, g.poNumber])).length) { duplicates.push(g.poNumber); continue; }
      const [{ id }] = await q<{ id: number }>("INSERT INTO pos (po_number, channel, file_name, created_at) VALUES (?, ?, ?, ?) RETURNING id", [g.poNumber, channel, fileName, now()]);
      for (const l of g.lines)
        await q("INSERT INTO po_lines (po_id, row_no, sku, qty, name, code, mrp) VALUES (?, ?, ?, ?, ?, ?, ?)", [id, l.rowNo, l.sku, l.qty, l.name, l.code, l.mrp]);
      created.push(id);
    }
    return { created, duplicates };
  });
}

type PoRow = Omit<PoSummary, "lineCount" | "labelCount">;
const PO_SELECT = `SELECT id, po_number AS "poNumber", channel, file_name AS "fileName", created_at AS "createdAt" FROM pos`;
const summary = (po: PoRow, qtys: string[]): PoSummary =>
  ({ ...po, lineCount: qtys.length, labelCount: qtys.reduce((sum, q) => sum + (parseInt(q.replace(/,/g, ""), 10) || 0), 0) });

export async function listPos(): Promise<PoSummary[]> {
  const pos = await query<PoRow>(`${PO_SELECT} ORDER BY id DESC`);
  const qtys = new Map<number, string[]>();
  for (const l of await query<{ po_id: number; qty: string }>("SELECT po_id, qty FROM po_lines"))
    qtys.set(l.po_id, [...(qtys.get(l.po_id) ?? []), l.qty]);
  return pos.map((p) => summary(p, qtys.get(p.id) ?? []));
}
export async function getPo(id: number) {
  const [po] = await query<PoRow>(`${PO_SELECT} WHERE id = ?`, [id]);
  if (!po) return;
  const lines = await query<PoLine>(`SELECT id, row_no AS "rowNo", sku, qty, name, code, mrp FROM po_lines WHERE po_id = ? ORDER BY id`, [id]);
  return { ...summary(po, lines.map((l) => l.qty)), lines };
}
export const deletePo = async (id: number) => { await query("DELETE FROM pos WHERE id = ?", [id]); };
