import { COOKIE, sessionToken } from "@/lib/auth";

export async function POST(request: Request) {
  const password = process.env.APP_PASSWORD;
  const given = String((await request.formData()).get("password") ?? "");
  const to = (path: string) => new Response(null, { status: 303, headers: { location: path } });
  if (!password) return to("/");
  const token = await sessionToken(password);
  if (!given || (await sessionToken(given)) !== token) {
    await new Promise((done) => setTimeout(done, 1500)); // slows down guessing
    return to("/login?wrong=1");
  }
  const response = to("/");
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  response.headers.set("set-cookie", `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 3600}${secure}`);
  return response;
}
