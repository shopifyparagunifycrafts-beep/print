"use client";
import { useEffect, useRef, useState } from "react";
import { mmToDots } from "@/lib/label/geometry";
import { renderLabel, type Images, type Problem } from "@/lib/label/render";
import type { Fields, Template } from "@/lib/types";

const cache: Images = new Map();
const load = (src: string) => new Promise<void>((done) => {
  const img = new Image();
  img.onload = () => { cache.set(src, img); done(); };
  img.onerror = () => done();
  img.src = src;
});

export default function LabelCanvas({ template, fields, pxPerMm, onProblems }: {
  template: Template; fields: Fields; pxPerMm: number; onProblems?: (p: Problem[]) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    const missing = template.elements.flatMap((e) => (e.type === "image" && !cache.has(e.src) ? [e.src] : []));
    if (missing.length) Promise.all(missing.map(load)).then(() => setLoaded((n) => n + 1));
  }, [template]);
  useEffect(() => {
    const canvas = ref.current!;
    canvas.width = mmToDots(template.widthMm, template.dpi);
    canvas.height = mmToDots(template.heightMm, template.dpi);
    // Draw first: `onProblems?.(renderLabel(…))` would skip the drawing when there is no onProblems.
    const problems = renderLabel(canvas.getContext("2d", { willReadFrequently: true })!, template, fields, cache);
    onProblems?.(problems);
  }, [template, fields, loaded, onProblems]);
  return <canvas ref={ref} className="label" style={{ width: template.widthMm * pxPerMm, height: template.heightMm * pxPerMm }} />;
}
