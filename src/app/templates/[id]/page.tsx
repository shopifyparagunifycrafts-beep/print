"use client";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, message } from "@/components/client";
import Designer from "@/components/Designer";
import type { Sku, TemplateRecord } from "@/lib/types";

export default function EditTemplate() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<{ record: TemplateRecord; skus: Sku[] }>();
  const [error, setError] = useState("");
  useEffect(() => {
    Promise.all([api<TemplateRecord>(`/api/templates/${id}`), api<Sku[]>("/api/skus")])
      .then(([record, skus]) => setData({ record, skus }))
      .catch((e) => setError(message(e)));
  }, [id]);
  if (error) return <div className="banner error">{error}</div>;
  return data ? <Designer record={data.record} skus={data.skus} /> : <p>Loading…</p>;
}
