import { handle } from "@/lib/api";
import { readSheets } from "@/lib/sheet";

export const POST = (req: Request) => handle(async () => {
  const file = (await req.formData()).get("file");
  if (!(file instanceof File)) throw new Error("Choose a file");
  if (file.size > 10 * 1024 * 1024) throw new Error("File is larger than 10 MB");
  return { fileName: file.name, sheets: await readSheets(file.name, Buffer.from(await file.arrayBuffer())) };
});
