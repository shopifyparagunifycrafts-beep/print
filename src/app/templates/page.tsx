"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, message } from "@/components/client";
import LabelCanvas from "@/components/LabelCanvas";
import { trialTemplate } from "@/lib/label/defaults";
import type { TemplateRecord } from "@/lib/types";

const SAMPLE = { sku: "SAMPLE-SKU", name: "Sample product name", code: "X000000000", mrp: "999", channel: "Amazon", po: "PO-SAMPLE", qty: "1", monthyear: "Jan 2027" };

export default function Templates() {
  const router = useRouter();
  const [list, setList] = useState<TemplateRecord[]>([]);
  const [error, setError] = useState("");
  const refresh = useCallback(() => api<TemplateRecord[]>("/api/templates").then(setList).catch((e) => setError(message(e))), []);
  useEffect(() => { refresh(); }, [refresh]);

  async function create() {
    const name = prompt("Name of the new template");
    if (!name) return;
    try {
      const { id } = await api<{ id: number }>("/api/templates", "POST", { name, channel: "", data: trialTemplate() });
      router.push(`/templates/${id}`);
    } catch (e) { setError(message(e)); }
  }
  async function remove(t: TemplateRecord) {
    if (!confirm(`Delete template "${t.name}"?`)) return;
    await api(`/api/templates/${t.id}`, "DELETE").catch((e) => setError(message(e)));
    refresh();
  }

  return (
    <>
      <h1>Templates</h1>
      {error && <div className="banner error">{error}</div>}
      <p><button className="primary" onClick={create}>New template</button></p>
      <div className="row" style={{ alignItems: "stretch" }}>
        {list.map((t) => (
          <div className="card" key={t.id}>
            <h2><Link href={`/templates/${t.id}`}>{t.name}</Link></h2>
            <div className="preview"><LabelCanvas template={t.data} fields={SAMPLE} pxPerMm={Math.min(5, 280 / t.data.widthMm)} /></div>
            <p className="muted">{t.data.widthMm} × {t.data.heightMm} mm{t.channel && ` · ${t.channel}`}</p>
            <Link className="button" href={`/templates/${t.id}`}>Edit</Link>{" "}
            <button className="danger" onClick={() => remove(t)}>Delete</button>
          </div>
        ))}
      </div>
    </>
  );
}
