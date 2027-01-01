"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, message } from "@/components/client";
import { guessHeaderRow, guessSkuMap, PO_COLUMNS, rowsToSkus, type SkuMap } from "@/lib/po";
import type { Sheet } from "@/lib/sheet";
import type { Sku } from "@/lib/types";

const COLUMNS: [keyof SkuMap, string][] = [["sku", "SKU"], ["name", "Product name"], ["amazonCode", "Amazon FNSKU"], ["amazonMrp", "Amazon MRP"], ["blinkitCode", "Blinkit UPC"], ["blinkitMrp", "Blinkit MRP"]];
const EMPTY = { sku: "", name: "", amazonCode: "", amazonMrp: "", blinkitCode: "", blinkitMrp: "" };

export default function SkuMaster() {
  const [skus, setSkus] = useState<Sku[]>([]);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState<{ fileName: string; sheets: Sheet[] }>();
  const [sheetIndex, setSheetIndex] = useState(0);
  const [headerRow, setHeaderRow] = useState(0);
  const [map, setMap] = useState<SkuMap>({});
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [conflictList, setConflictList] = useState<string[]>([]);

  const refresh = useCallback(() => api<Sku[]>("/api/skus").then(setSkus).catch((e) => setError(message(e))), []);
  useEffect(() => { refresh(); }, [refresh]);

  const rows = useMemo(() => file?.sheets[sheetIndex]?.rows ?? [], [file, sheetIndex]);
  const header = rows[headerRow] ?? [];
  const parsed = useMemo(() => rowsToSkus(rows.slice(headerRow + 1), map), [rows, headerRow, map]);

  function useSheet(sheets: Sheet[], index: number) {
    const r = sheets[index]?.rows ?? [];
    const h = guessHeaderRow(r, [PO_COLUMNS.sku, ["fnsku"], ["upc"], ["mrp"]]);
    setSheetIndex(index); setHeaderRow(h); setMap(guessSkuMap(r[h] ?? []));
  }
  async function upload(input: HTMLInputElement) {
    const chosen = input.files?.[0];
    if (!chosen) return;
    setError(""); setNotice(""); setConflictList([]);
    try {
      const data = new FormData();
      data.set("file", chosen);
      const result = await api<{ fileName: string; sheets: Sheet[] }>("/api/parse", "POST", data);
      setFile(result); useSheet(result.sheets, 0);
    } catch (e) { setError(message(e)); }
    input.value = "";
  }
  async function save(list: Sku[], replace: boolean) {
    setError("");
    try {
      await api("/api/skus", "POST", { skus: list, replace });
      setNotice(`${list.length} SKU(s) saved`); refresh();
      return true;
    } catch (e) { setError(message(e)); return false; }
  }
  async function importFile() {
    if (await save(parsed.skus, false)) { setConflictList(parsed.conflicts); setFile(undefined); }
  }
  async function saveForm() {
    const sku: Sku = { key: "", sku: form.sku, name: form.name, channels: {
      amazon: { code: form.amazonCode, mrp: form.amazonMrp }, blinkit: { code: form.blinkitCode, mrp: form.blinkitMrp } } };
    if (await save([sku], true)) setForm(EMPTY);
  }
  async function remove(s: Sku) {
    if (!confirm(`Delete SKU ${s.sku}?`)) return;
    await api(`/api/skus?key=${encodeURIComponent(s.key)}`, "DELETE").catch((e) => setError(message(e)));
    refresh();
  }
  const edit = (s: Sku) => setForm({ sku: s.sku, name: s.name, amazonCode: s.channels.amazon?.code ?? "", amazonMrp: s.channels.amazon?.mrp ?? "", blinkitCode: s.channels.blinkit?.code ?? "", blinkitMrp: s.channels.blinkit?.mrp ?? "" });
  const shown = skus.filter((s) => JSON.stringify(s).toLowerCase().includes(search.toLowerCase()));

  return (
    <>
      <h1>SKU master <span className="muted">{skus.length} SKUs</span></h1>
      {error && <div className="banner error">{error}</div>}
      {notice && <div className="banner">{notice}</div>}
      {conflictList.length > 0 && <div className="banner warn">{conflictList.map((c, i) => <div key={i}>{c}</div>)}</div>}
      <div className="card">
        <h2>Import from Excel or CSV</h2>
        <p className="muted">For your “FNSKU &amp; MRP” sheet: in Google Sheets choose File → Download → Microsoft Excel, then pick that file here. Blank cells never overwrite saved values.</p>
        <input type="file" accept=".xlsx,.csv,.tsv,.txt" onChange={(e) => upload(e.target)} />
        {file && (
          <>
            <div className="row" style={{ marginTop: 10 }}>
              {file.sheets.length > 1 && <label>Sheet<select value={sheetIndex} onChange={(e) => useSheet(file.sheets, Number(e.target.value))}>{file.sheets.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}</select></label>}
              <label>Title row<input type="number" min={1} value={headerRow + 1} onChange={(e) => { const h = Math.max(0, Number(e.target.value) - 1); setHeaderRow(h); setMap(guessSkuMap(rows[h] ?? [])); }} /></label>
              {COLUMNS.map(([key, label]) => (
                <label key={key}>{label}<select value={map[key] ?? ""} onChange={(e) => setMap({ ...map, [key]: e.target.value === "" ? undefined : Number(e.target.value) })}>
                  <option value="">(none)</option>{header.map((h, i) => <option key={i} value={i}>{`${i + 1}: ${h}`}</option>)}
                </select></label>
              ))}
            </div>
            <p><button className="primary" disabled={map.sku === undefined || !parsed.skus.length} onClick={importFile}>Import {parsed.skus.length} SKUs</button>{" "}<button onClick={() => setFile(undefined)}>Cancel</button></p>
          </>
        )}
      </div>
      <div className="card">
        <h2>Add or change one SKU</h2>
        <div className="row">
          {(Object.keys(EMPTY) as (keyof typeof EMPTY)[]).map((k) => (
            <label key={k}>{COLUMNS.find(([c]) => c === k)![1]}<input value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></label>
          ))}
          <button className="primary" disabled={!form.sku.trim()} onClick={saveForm}>Save SKU</button>
          <button onClick={() => setForm(EMPTY)}>Clear</button>
        </div>
      </div>
      <p><input placeholder="Search SKU or code" value={search} onChange={(e) => setSearch(e.target.value)} /></p>
      <div className="scroll">
        <table>
          <thead><tr>{COLUMNS.map(([k, l]) => <th key={k}>{l}</th>)}<th /></tr></thead>
          <tbody>
            {shown.map((s) => (
              <tr key={s.key}>
                <td>{s.sku}</td><td>{s.name}</td><td>{s.channels.amazon?.code}</td><td>{s.channels.amazon?.mrp}</td><td>{s.channels.blinkit?.code}</td><td>{s.channels.blinkit?.mrp}</td>
                <td><button onClick={() => edit(s)}>Edit</button> <button className="danger" onClick={() => remove(s)}>Delete</button></td>
              </tr>
            ))}
            {!skus.length && <tr><td colSpan={7} className="muted">No SKUs yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
