import { handle } from "@/lib/api";
import { deletePo, getPo } from "@/lib/db";

type P = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";
export const GET = (_: Request, { params }: P) => handle(async () => {
  const po = await getPo(Number((await params).id));
  if (!po) throw new Error("PO not found");
  return po;
});
export const DELETE = (_: Request, { params }: P) => handle(async () => { await deletePo(Number((await params).id)); });
