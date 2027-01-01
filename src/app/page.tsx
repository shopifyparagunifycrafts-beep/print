"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, message } from "@/components/client";
import { guessHeaderRow, guessPoMap, PO_COLUMNS, rowsToPos, type PoColumn, type PoMap } from "@/lib/po";
import type { Sheet } from "@/lib/sheet";
import { CHANNELS, type Channel, type PoSummary } from "@/lib/types";

const LABELS: Record<PoColumn, string> = { sku: "SKU", qty: "Quantity", po: "PO number", name: "Product name", code: "FNSKU / UPC", mrp: "MRP" };
const memory = (channel: Channel) => `po-map-${channel}`;

export default function PurchaseOrders() {
  const router = useRouter();
  const [pos, setPos] = useState<PoSummary[]>([]);
  const [channel, setChannel] = useState<Channel>("amazon");
  const [file, setFile] = useState<{ fileName: string; sheets: Sheet[] }>();
  const [sheetIndex, setSheetIndex] = useState(0);
  const [headerRow, setHeaderRow] = useState(0);
  const [map, setMap] = useState<PoMap>({});
  const [poNumber, setPoNumber] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(() => api<PoSummary[]>("/api/pos").then(setPos).catch((e) => setError(message(e))), []);
  useEffect(() => { refresh(); }, [refresh]);

  const rows = useMemo(() => file?.sheets[sheetIndex]?.rows ?? [], [file, sheetIndex]);
  const header = rows[headerRow] ?? [];

  /** Reuse the last mapping for this channel when the same column titles are present. */
  function mapFor(row: string[], ch: Channel): PoMap {
    const saved: Partial<Record<PoColumn, string>> = JSON.parse(localStorage.getItem(memory(ch)) ?? "{}");
    const out = guessPoMap(row);
    for (const [field, title] of Object.entries(saved) as [PoColumn, string][]) {
      const i = row.indexOf(title);
      if (i >= 0) out[field] = i;
    }
    return out;
  }
  function useSheet(sheets: Sheet[], index: number, ch: Channel) {
    const r = sheets[index]?.rows ?? [];
    const h = guessHeaderRow(r, Object.values(PO_COLUMNS));
    setSheetIndex(index); setHeaderRow(h); setMap(mapFor(r[h] ?? [], ch));
  }
  async function upload(input: HTMLInputElement) {
    const chosen = input.files?.[0];
    if (!chosen) return;
    setError(""); setNotice("");
    try {
      const form = new FormData();
      form.set("file", chosen);
      const parsed = await api<{ fileName: string; sheets: Sheet[] }>("/api/parse", "POST", form);
      setFile(parsed); setPoNumber(""); useSheet(parsed.sheets, 0, channel);
    } catch (e) { setError(message(e)); }
    input.value = "";
  }

  const groups = useMemo(() => rowsToPos(rows.slice(headerRow + 1), map, poNumber, headerRow + 2), [rows, headerRow, map, poNumber]);
  const ready = (map.sku !== undefined || map.code !== undefined) && map.qty !== undefined && groups.length > 0 && groups.every((g) => g.poNumber);

  async function save() {
    setError("");
    try {
      const r = await api<{ created: number[]; duplicates: string[] }>("/api/pos", "POST", { channel, fileName: file!.fileName, groups });
      localStorage.setItem(memory(channel), JSON.stringify(Object.fromEntries(Object.entries(map).map(([f, i]) => [f, header[i as number]]))));
      if (r.duplicates.length) setError(`Already uploaded, so skipped: ${r.duplicates.join(", ")}. Delete the old PO first to upload it again.`);
      if (!r.created.length) return;
      setFile(undefined);
      if (r.created.length === 1 && !r.duplicates.length) router.push(`/po/${r.created[0]}`);
      else { setNotice(`${r.created.length} PO(s) saved`); refresh(); }
    } catch (e) { setError(message(e)); }
  }
  async function remove(po: PoSummary) {
    if (!confirm(`Delete PO ${po.poNumber} (${po.lineCount} lines)? This cannot be undone.`)) return;
    await api(`/api/pos/${po.id}`, "DELETE").catch((e) => setError(message(e)));
    refresh();
  }

  return (
    <>
      <h1>Purchase orders</h1>
      {error && <div className="banner error">{error}</div>}
      {notice && <div className="banner">{notice}</div>}
      <div className="card">
        <h2>Upload a PO</h2>
        <div className="row">
          <label>Channel
            <select value={channel} onChange={(e) => { const c = e.target.value as Channel; setChannel(c); setMap(mapFor(header, c)); }}>
              {CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label>Excel (.xlsx) or CSV file<input type="file" accept=".xlsx,.csv,.tsv,.txt" onChange={(e) => upload(e.target)} /></label>
        </div>
        {file && (
          <>
            <p className="muted">{file.fileName}: check that each column below is correct.</p>
            <div className="row">
              {file.sheets.length > 1 && (
                <label>Sheet<select value={sheetIndex} onChange={(e) => useSheet(file.sheets, Number(e.target.value), channel)}>
                  {file.sheets.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}
                </select></label>
              )}
              <label>Title row<input type="number" min={1} value={headerRow + 1} onChange={(e) => { const h = Math.max(0, Number(e.target.value) - 1); setHeaderRow(h); setMap(mapFor(rows[h] ?? [], channel)); }} /></label>
              {(Object.keys(LABELS) as PoColumn[]).map((f) => (
                <label key={f}>{LABELS[f]}
                  <select value={map[f] ?? ""} onChange={(e) => setMap({ ...map, [f]: e.target.value === "" ? undefined : Number(e.target.value) })}>
                    <option value="">(none)</option>
                    {header.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                  </select>
                </label>
              ))}
              {(map.po === undefined || groups.some((g) => !g.poNumber)) && (
                <label>PO number (not in file)<input value={poNumber} onChange={(e) => setPoNumber(e.target.value)} /></label>
              )}
            </div>
            <p>
              <button className="primary" disabled={!ready} onClick={save}>Save {groups.length} PO(s), {groups.reduce((n, g) => n + g.lines.length, 0)} lines</button>{" "}
              <button onClick={() => setFile(undefined)}>Cancel</button>
              {!ready && <span className="muted"> Choose SKU (or code) and Quantity, and give a PO number.</span>}
            </p>
          </>
        )}
      </div>
      <table>
        <thead><tr><th>PO number</th><th>Channel</th><th>Lines</th><th>Labels</th><th>Uploaded</th><th>File</th><th /></tr></thead>
        <tbody>
          {pos.map((p) => (
            <tr key={p.id}>
              <td><Link href={`/po/${p.id}`}>{p.poNumber}</Link></td><td>{p.channel}</td><td>{p.lineCount}</td><td>{p.labelCount}</td>
              <td>{new Date(p.createdAt).toLocaleString("en-IN")}</td><td>{p.fileName}</td>
              <td><button className="danger" onClick={() => remove(p)}>Delete</button></td>
            </tr>
          ))}
          {!pos.length && <tr><td colSpan={7} className="muted">No POs yet.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
