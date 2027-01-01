import { handle } from "@/lib/api";
import { createPos, listPos } from "@/lib/db";
import { CHANNELS } from "@/lib/types";

export const dynamic = "force-dynamic";
export const GET = () => handle(listPos);
export const POST = (req: Request) => handle(async () => {
  const { channel, fileName, groups } = await req.json();
  if (!CHANNELS.includes(channel)) throw new Error("Choose a channel");
  if (!groups?.length) throw new Error("No PO lines found");
  if (groups.some((g: { poNumber: string }) => !g.poNumber)) throw new Error("Enter the PO number");
  return createPos(channel, fileName, groups);
});
