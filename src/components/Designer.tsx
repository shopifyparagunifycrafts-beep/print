"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { newId, SIZE_PRESETS, textEl } from "@/lib/label/defaults";
import { FIELD_NAMES, monthYear } from "@/lib/label/fields";
import type { Problem } from "@/lib/label/render";
import { CHANNELS, type Channel, type Element, type Sku, type Template, type TemplateRecord } from "@/lib/types";
import { api, message } from "./client";
import LabelCanvas from "./LabelCanvas";

const snap = (mm: number) => Math.round(mm * 2) / 2;
const round = (n: number, places = 2) => Math.round(n * 10 ** places) / 10 ** places;
const FONTS = ["Arial", "Arial Narrow", "Calibri", "Segoe UI", "Verdana", "Tahoma", "Times New Roman", "Courier New", "Nirmala UI"];

export default function Designer({ record, skus }: { record: TemplateRecord; skus: Sku[] }) {
  const router = useRouter();
  const [name, setName] = useState(record.name);
  const [channel, setChannel] = useState<Channel | "">(record.channel);
  const [history, setHistory] = useState<Template[]>([record.data]);
  const [selectedId, setSelectedId] = useState<string>();
  const [zoom, setZoom] = useState(() => Math.min(12, Math.round(540 / record.data.widthMm)));
  const [sampleKey, setSampleKey] = useState("");
  const [problems, setProblems] = useState<Problem[]>([]);
  const [status, setStatus] = useState("");
  const [savedState, setSavedState] = useState(() => JSON.stringify([record.name, record.channel, record.data]));
  const drag = useRef<{ x: number; y: number; el: Element; resize: boolean; moved: boolean } | null>(null);

  const template = history[history.length - 1];
  const selected = template.elements.find((e) => e.id === selectedId);
  const dirty = JSON.stringify([name, channel, template]) !== savedState;
  const onProblems = useCallback((p: Problem[]) => setProblems(p), []);

  /** record=false replaces the current step, used while dragging so one drag is one undo. */
  const change = useCallback((next: (t: Template) => Template, keep = true) => {
    setStatus("");
    setHistory((h) => (keep ? [...h.slice(-99), next(h[h.length - 1])] : [...h.slice(0, -1), next(h[h.length - 1])]));
  }, []);
  const patch = useCallback((id: string, p: Partial<Element>, keep = true) =>
    change((t) => ({ ...t, elements: t.elements.map((e) => (e.id === id ? ({ ...e, ...p } as Element) : e)) }), keep), [change]);
  const set = (p: Partial<Element>) => selected && patch(selected.id, p);
  const undo = () => setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h));

  function add(el: Element) { change((t) => ({ ...t, elements: [...t.elements, el] })); setSelectedId(el.id); }
  const box = (w: number, h: number) => ({ id: newId(), x: template.marginMm + 1, y: template.marginMm + 1, w, h, rotation: 0 as const });
  function addImage(file?: File) {
    if (!file) return;
    if (file.size > 1024 * 1024) return setStatus("Use an image smaller than 1 MB");
    const reader = new FileReader();
    reader.onload = () => add({ ...box(12, 8), type: "image", src: String(reader.result) });
    reader.readAsDataURL(file);
  }

  useEffect(() => {
    function key(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key === "z") { e.preventDefault(); return undo(); }
      if (!selected) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault(); change((t) => ({ ...t, elements: t.elements.filter((x) => x.id !== selected.id) })); setSelectedId(undefined);
      }
      const step = e.shiftKey ? 2 : 0.25;
      const move = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, number[]>)[e.key];
      if (move) { e.preventDefault(); patch(selected.id, { x: round(selected.x + move[0]), y: round(selected.y + move[1]) }); }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [selected, change, patch]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function down(e: React.PointerEvent, el: Element, resize: boolean) {
    e.stopPropagation(); e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setSelectedId(el.id);
    drag.current = { x: e.clientX, y: e.clientY, el, resize, moved: false };
  }
  function moveDrag(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const dx = snap((e.clientX - d.x) / zoom), dy = snap((e.clientY - d.y) / zoom);
    if (!d.moved && !dx && !dy) return;
    const p = d.resize
      ? { w: Math.max(d.el.type === "line" ? 0.25 : 1, d.el.w + dx), h: Math.max(d.el.type === "line" ? 0.25 : 1, d.el.h + dy) }
      : { x: round(d.el.x + dx), y: round(d.el.y + dy) };
    patch(d.el.id, p, !d.moved);
    d.moved = true;
  }

  async function save(asCopy: boolean) {
    const copyName = asCopy ? prompt("Name of the copy", `${name} copy`) : name;
    if (!copyName) return;
    try {
      const body = { name: copyName, channel, data: template };
      if (asCopy) router.push(`/templates/${(await api<{ id: number }>("/api/templates", "POST", body)).id}`);
      else { await api(`/api/templates/${record.id}`, "PUT", body); setSavedState(JSON.stringify([name, channel, template])); setStatus("Saved"); }
    } catch (e) { setStatus(message(e)); }
  }

  const fields = useMemo(() => {
    const sku = skus.find((s) => s.key === sampleKey);
    const values = sku?.channels[channel || "amazon"];
    return {
      sku: sku?.sku ?? "SAMPLE-SKU", name: sku ? sku.name : "Sample product name", code: sku ? values?.code ?? "" : "X000000000",
      mrp: sku ? values?.mrp ?? "" : "999", channel: channel || "amazon", po: "PO-SAMPLE", qty: "1", monthyear: monthYear(),
    };
  }, [skus, sampleKey, channel]);

  const unit = template.unit;
  const show = (mm: number) => round(unit === "in" ? mm / 25.4 : mm, unit === "in" ? 3 : 2);
  const read = (v: string) => (unit === "in" ? Number(v) * 25.4 : Number(v));
  const len = (label: string, value: number, apply: (mm: number) => void, min = 0) => (
    <label>{label} ({unit})<input type="number" step={unit === "in" ? 0.01 : 0.5} value={show(value)}
      onChange={(e) => { const mm = read(e.target.value); if (e.target.value !== "" && Number.isFinite(mm) && mm >= min) apply(mm); }} /></label>
  );
  const sizeKey = SIZE_PRESETS.findIndex(([, w, h]) => w === template.widthMm && h === template.heightMm);
  const m = template.marginMm;

  return (
    <>
      <p><Link href="/templates" onClick={(e) => { if (dirty && !confirm("Leave without saving?")) e.preventDefault(); }}>← Templates</Link></p>
      <div className="card row">
        <label>Template name<input value={name} onChange={(e) => setName(e.target.value)} style={{ width: 260 }} /></label>
        <label>Use for<select value={channel} onChange={(e) => setChannel(e.target.value as Channel | "")}>
          <option value="">any channel</option>{CHANNELS.map((c) => <option key={c}>{c}</option>)}
        </select></label>
        <label>Preview with<select value={sampleKey} onChange={(e) => setSampleKey(e.target.value)}>
          <option value="">sample data</option>{skus.map((s) => <option key={s.key} value={s.key}>{s.sku}</option>)}
        </select></label>
        <button className="primary" onClick={() => save(false)} disabled={!dirty}>Save</button>
        <button onClick={() => save(true)}>Save as copy</button>
        <button onClick={undo} disabled={history.length < 2}>Undo</button>
        <span className="muted">{status || (dirty ? "Unsaved changes" : "")}</span>
      </div>
      <div className="card row">
        <label>Size<select value={sizeKey} onChange={(e) => { const p = SIZE_PRESETS[Number(e.target.value)]; if (p) change((t) => ({ ...t, widthMm: p[1], heightMm: p[2] })); }}>
          <option value={-1}>Custom</option>{SIZE_PRESETS.map(([label], i) => <option key={label} value={i}>{label}</option>)}
        </select></label>
        <label>Units<select value={unit} onChange={(e) => change((t) => ({ ...t, unit: e.target.value as "mm" | "in" }))}><option value="mm">mm</option><option value="in">inch</option></select></label>
        {len("Width", template.widthMm, (v) => change((t) => ({ ...t, widthMm: Math.min(v, 300) })), 10)}
        {len("Height", template.heightMm, (v) => change((t) => ({ ...t, heightMm: Math.min(v, 300) })), 10)}
        {len("Gap", template.gapMm, (v) => change((t) => ({ ...t, gapMm: v })))}
        {len("Margin", template.marginMm, (v) => change((t) => ({ ...t, marginMm: v })))}
        <label>Labels across<input type="number" min={1} max={6} value={template.columns} onChange={(e) => change((t) => ({ ...t, columns: Math.min(6, Math.max(1, Math.floor(Number(e.target.value)) || 1)) }))} /></label>
        {template.columns > 1 && len("Space between", template.columnGapMm, (v) => change((t) => ({ ...t, columnGapMm: v })))}
        <label>Printer dpi<select value={template.dpi} onChange={(e) => change((t) => ({ ...t, dpi: Number(e.target.value) as 203 | 300 }))}><option value={203}>203</option><option value={300}>300</option></select></label>
        <label>Zoom<input type="range" min={3} max={16} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} /></label>
      </div>
      <div className="row" style={{ marginBottom: 10 }}>
        <button onClick={() => add(textEl({ ...box(20, 4), text: "Text" }))}>+ Text</button>
        <button onClick={() => add({ ...box(40, 10), type: "barcode", value: "{code}", symbology: "code128", showText: true, textSizePt: 7 })}>+ Barcode</button>
        <button onClick={() => add({ ...box(14, 14), type: "qr", value: "{code}" })}>+ QR code</button>
        <button onClick={() => add({ ...box(30, 0.5), type: "line" })}>+ Line</button>
        <button onClick={() => add({ ...box(30, 12), type: "box", thickness: 0.3 })}>+ Box</button>
        <label className="button" style={{ fontSize: 14, color: "inherit" }}>+ Image / logo<input type="file" accept="image/png,image/jpeg" hidden onChange={(e) => { addImage(e.target.files?.[0]); e.target.value = ""; }} /></label>
      </div>
      <div className="designer">
        <div className="stage" onPointerDown={() => setSelectedId(undefined)}>
          <div className="sheet" style={{ width: template.widthMm * zoom, height: template.heightMm * zoom }}>
            <LabelCanvas template={template} fields={fields} pxPerMm={zoom} onProblems={onProblems} />
            <div className="margin" style={{ left: m * zoom, top: m * zoom, right: m * zoom, bottom: m * zoom }} />
            {template.elements.map((el) => (
              <div key={el.id} data-type={el.type} className={`object ${el.id === selectedId ? "selected" : ""}`}
                style={{ left: el.x * zoom, top: el.y * zoom, width: el.w * zoom, height: Math.max(el.h * zoom, 6) }}
                onPointerDown={(e) => down(e, el, false)} onPointerMove={moveDrag} onPointerUp={() => (drag.current = null)}>
                {el.id === selectedId && <div className="handle" onPointerDown={(e) => down(e, el, true)} onPointerMove={moveDrag} onPointerUp={() => (drag.current = null)} />}
              </div>
            ))}
          </div>
          {problems.map((p, i) => <div key={i} className={p.blocking ? "error" : "warn"} style={{ marginTop: 10 }}>{p.message}</div>)}
        </div>
        <div className="card">
          {!selected ? <p className="muted">Click an object to edit it. Drag to move, drag the blue corner to resize, arrow keys to nudge, Delete to remove.<br /><br />Fields: {FIELD_NAMES.map((f) => `{${f}}`).join(" ")}. Add ? to print nothing when empty, as in {"{name?}"}.</p> : (
            <div className="props">
              <h2 className="wide">{selected.type}</h2>
              {(selected.type === "text" || selected.type === "barcode" || selected.type === "qr") && (
                <>
                  <label className="wide">{selected.type === "text" ? "Text" : "Value"}
                    <textarea rows={2} value={selected.type === "text" ? selected.text : selected.value}
                      onChange={(e) => set(selected.type === "text" ? { text: e.target.value } : { value: e.target.value })} />
                  </label>
                  <label className="wide">Insert field<select value="" onChange={(e) => set(selected.type === "text" ? { text: `${selected.text}{${e.target.value}}` } : { value: `${selected.value}{${e.target.value}}` })}>
                    <option value="">choose…</option>{FIELD_NAMES.map((f) => <option key={f}>{f}</option>)}
                  </select></label>
                </>
              )}
              {selected.type === "text" && (
                <>
                  <label>Font<select value={selected.font} onChange={(e) => set({ font: e.target.value })}>{FONTS.map((f) => <option key={f}>{f}</option>)}</select></label>
                  <label>Size (pt)<input type="number" min={4} max={100} step={0.5} value={selected.sizePt} onChange={(e) => set({ sizePt: Number(e.target.value) || 4 })} /></label>
                  <label>Align<select value={selected.align} onChange={(e) => set({ align: e.target.value as "left" })}><option>left</option><option>center</option><option>right</option></select></label>
                  <label>Vertical<select value={selected.valign} onChange={(e) => set({ valign: e.target.value as "top" })}><option>top</option><option>middle</option><option>bottom</option></select></label>
                  {(["bold", "italic", "wrap", "shrink", "invert"] as const).map((k) => (
                    <label className="check" key={k}><input type="checkbox" checked={selected[k]} onChange={(e) => set({ [k]: e.target.checked })} />
                      {{ bold: "Bold", italic: "Italic", wrap: "Wrap lines", shrink: "Shrink to fit", invert: "White on black" }[k]}</label>
                  ))}
                </>
              )}
              {selected.type === "barcode" && (
                <>
                  <label>Type<select value={selected.symbology} onChange={(e) => set({ symbology: e.target.value as "code128" })}>
                    <option value="code128">Code 128</option><option value="ean13">EAN-13</option><option value="ean8">EAN-8</option><option value="upca">UPC-A</option>
                  </select></label>
                  <label>Number size (pt)<input type="number" min={4} max={30} value={selected.textSizePt} onChange={(e) => set({ textSizePt: Number(e.target.value) || 4 })} /></label>
                  <label className="check wide"><input type="checkbox" checked={selected.showText} onChange={(e) => set({ showText: e.target.checked })} />Show number under bars</label>
                </>
              )}
              {selected.type === "box" && len("Thickness", selected.thickness, (v) => set({ thickness: v }), 0.1)}
              {len("Left", selected.x, (v) => set({ x: v }), -300)}
              {len("Top", selected.y, (v) => set({ y: v }), -300)}
              {len("Width", selected.w, (v) => set({ w: v }), 0.1)}
              {len("Height", selected.h, (v) => set({ h: v }), 0.1)}
              <label>Rotate<select value={selected.rotation} onChange={(e) => set({ rotation: Number(e.target.value) as 0 })}>{[0, 90, 180, 270].map((r) => <option key={r} value={r}>{r}°</option>)}</select></label>
              <div className="wide row">
                <button onClick={() => set({ x: m })}>Left</button>
                <button onClick={() => set({ x: round((template.widthMm - selected.w) / 2) })}>Centre</button>
                <button onClick={() => set({ x: round(template.widthMm - m - selected.w) })}>Right</button>
                <button onClick={() => set({ y: m })}>Top</button>
                <button onClick={() => set({ y: round((template.heightMm - selected.h) / 2) })}>Middle</button>
                <button onClick={() => set({ y: round(template.heightMm - m - selected.h) })}>Bottom</button>
              </div>
              <div className="wide row">
                <button onClick={() => add({ ...selected, id: newId(), x: selected.x + 1, y: selected.y + 1 })}>Duplicate</button>
                <button onClick={() => change((t) => ({ ...t, elements: [...t.elements.filter((e) => e.id !== selected.id), selected] }))}>To front</button>
                <button className="danger" onClick={() => { change((t) => ({ ...t, elements: t.elements.filter((e) => e.id !== selected.id) })); setSelectedId(undefined); }}>Delete</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
