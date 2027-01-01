import { listSkus, listTemplates } from "@/lib/db";

export const dynamic = "force-dynamic";
export const GET = async () => new Response(JSON.stringify({ savedAt: new Date().toISOString(), templates: await listTemplates(), skus: await listSkus() }, null, 2), {
  headers: { "content-type": "application/json", "content-disposition": `attachment; filename="label-backup-${new Date().toISOString().slice(0, 10)}.json"` },
});
