import { handle } from "@/lib/api";
import { createTemplate, listTemplates } from "@/lib/db";

export const dynamic = "force-dynamic";
export const GET = () => handle(listTemplates);
export const POST = (req: Request) => handle(async () => {
  const { name, channel, data } = await req.json();
  if (!name?.trim()) throw new Error("Give the template a name");
  return { id: await createTemplate(name.trim(), channel ?? "", data) };
});
