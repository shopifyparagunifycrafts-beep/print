import { handle } from "@/lib/api";
import { deleteSku, listSkus, saveSkus } from "@/lib/db";

export const dynamic = "force-dynamic";
export const GET = () => handle(listSkus);
export const POST = (req: Request) => handle(async () => {
  const { skus, replace } = await req.json();
  return { saved: await saveSkus(skus, Boolean(replace)) };
});
export const DELETE = (req: Request) => handle(() => deleteSku(new URL(req.url).searchParams.get("key") ?? ""));
