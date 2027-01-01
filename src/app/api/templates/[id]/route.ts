import { handle } from "@/lib/api";
import { deleteTemplate, getTemplate, updateTemplate } from "@/lib/db";

type P = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";
export const GET = (_: Request, { params }: P) => handle(async () => {
  const t = await getTemplate(Number((await params).id));
  if (!t) throw new Error("Template not found");
  return t;
});
export const PUT = (req: Request, { params }: P) => handle(async () => {
  const { name, channel, data } = await req.json();
  if (!name?.trim()) throw new Error("Give the template a name");
  await updateTemplate(Number((await params).id), name.trim(), channel ?? "", data);
});
export const DELETE = (_: Request, { params }: P) => handle(async () => { await deleteTemplate(Number((await params).id)); });
