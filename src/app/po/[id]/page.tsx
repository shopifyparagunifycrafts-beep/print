"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, message } from "@/components/client";
import LabelCanvas from "@/components/LabelCanvas";
import { mmToDots } from "@/lib/label/geometry";
import { renderLabel, type Problem } from "@/lib/label/render";
import { resolveLine } from "@/lib/po";
import type { PoLine, PoSummary, Sku, TemplateRecord } from "@/lib/types";

export default function PoPage() {
  const { id } = useParams<{ id: string }>();
  const [po, setPo] = useState<PoSummary & { lines: PoLine[] }>();
  const [skus, setSkus] = useState<Sku[]>([]);
  const [templates, setTemplates] = useState<TemplateRecord[]>([]);
  const [templateId, setTemplateId] = useState<number>();
  const [current, setCurrent] = useState(0);
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [problems, setProblems] = useState<Problem[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api<PoSummary & { lines: PoLine[] }>(`/api/pos/${id}`), api<Sku[]>("/api/skus"), api<TemplateRecord[]>("/api/templates")])
      .then(([p, s, t]) => {
        setPo(p); setSkus(s); setTemplates(t);
        setTemplateId((t.find((x) => x.channel === p.channel) ?? t[0])?.id);
      })
      .catch((e) => setError(message(e)));
  }, [id]);

  const template = templates.find((t) => t.id === templateId)?.data;
  const lines = useMemo(() => {
    if (!po) return [];
    const bySku = new Map(skus.map((s) => [s.key, s]));
    const byCode = new Map(skus.flatMap((s) => Object.entries(s.channels).map(([c, v]) => [`${c}:${v.code}`, s] as [string, Sku])));
    return po.lines.map((l) => ({ line: l, ...resolveLine(l, po.channel, po.poNumber, bySku, byCode) }));
  }, [po, skus]);

  /** Every line is drawn once off screen, so a problem shows before anything is printed. */
  const checks = useMemo(() => {
    if (!template) return [];
    const canvas = document.createElement("canvas");
    canvas.width = mmToDots(template.widthMm, template.dpi); canvas.height = mmToDots(template.heightMm, template.dpi);
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const hasImage = template.elements.some((e) => e.type === "image");
    return lines.map((l) => {
      const found = renderLabel(ctx, template, l.fields).filter((p) => !(hasImage && p.message === "Image is not loaded"));
      const errors = [...new Set([...l.errors, ...found.filter((p) => p.blocking).map((p) => p.message)])];
      const warnings = [...new Set([...l.warnings, ...found.filter((p) => !p.blocking).map((p) => p.message)])];
      return { errors, warnings };
    });
  }, [template, lines]);

  const onProblems = useCallback((p: Problem[]) => setProblems(p), []);
  if (error) return <div className="banner error">{error}</div>;
  if (!po) return <p>Loading…</p>;

  const qtyOf = (i: number) => quantities[lines[i].line.id] ?? lines[i].qty;
  const included = lines.map((_, i) => i).filter((i) => !excluded.has(lines[i].line.id) && !checks[i]?.errors.length);
  const total = included.reduce((n, i) => n + qtyOf(i), 0);
  const blocked = checks.filter((c) => c.errors.length).length;
  const rolls = template ? included.reduce((n, i) => n + Math.ceil(qtyOf(i) / template.columns), 0) : 0;
  const selected = lines[current];
  const zoom = template ? Math.min(8, 340 / template.widthMm) : 8;

  return (
    <>
      <p><Link href="/">← Purchase orders</Link></p>
      <h1>PO {po.poNumber} <span className="muted">{po.channel} · {po.fileName}</span></h1>
      {blocked > 0 && <div className="banner error">{blocked} line(s) cannot be printed yet. Fix the SKU master or the file; they are left out of the total.</div>}
      <div className="split">
        <div className="scroll">
          <table>
            <thead><tr><th /><th>SKU</th><th>Code</th><th>MRP</th><th>Labels</th><th>Check</th></tr></thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.line.id} className={`clickable ${i === current ? "selected" : ""}`} onClick={() => setCurrent(i)}>
                  <td><input type="checkbox" aria-label={`Include ${l.fields.sku}`} disabled={!!checks[i]?.errors.length}
                    checked={included.includes(i)}
                    onChange={(e) => { const next = new Set(excluded); if (e.target.checked) next.delete(l.line.id); else next.add(l.line.id); setExcluded(next); }} /></td>
                  <td>{l.fields.sku || "(no SKU)"}</td><td>{l.fields.code}</td><td>{l.fields.mrp}</td>
                  <td><input type="number" min={0} aria-label={`Quantity ${l.fields.sku}`} value={qtyOf(i)}
                    onChange={(e) => setQuantities({ ...quantities, [l.line.id]: Math.max(0, Math.floor(Number(e.target.value))) })} /></td>
                  <td>
                    {checks[i]?.errors.map((m) => <div key={m} className="error">{m}</div>)}
                    {checks[i]?.warnings.map((m) => <div key={m} className="warn">{m}</div>)}
                    {!checks[i]?.errors.length && !checks[i]?.warnings.length && <span className="ok">OK</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card">
          <label>Template
            <select value={templateId ?? ""} onChange={(e) => setTemplateId(Number(e.target.value))}>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          {template && selected && (
            <>
              <p className="muted">{template.widthMm} × {template.heightMm} mm · {template.dpi} dpi · row {selected.line.rowNo} of the file</p>
              <div className="preview"><LabelCanvas template={template} fields={selected.fields} pxPerMm={zoom} onProblems={onProblems} /></div>
              {problems.map((p, i) => <div key={i} className={p.blocking ? "error" : "warn"}>{p.message}</div>)}
              <h2 style={{ marginTop: 14 }}>{total} labels from {included.length} line(s)</h2>
              <p className="muted">About {((rolls * (template.heightMm + template.gapMm)) / 1000).toFixed(1)} m of label roll.</p>
              <button className="primary" disabled>Print all</button>
              <p className="muted">Printing is added in the next stage, once the DCode printer is connected. Quantity changes and ticks here are not saved yet.</p>
            </>
          )}
        </div>
      </div>
    </>
  );
}
