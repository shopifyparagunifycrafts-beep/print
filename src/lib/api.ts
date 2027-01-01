/** Server-side: run a route body and report failures as JSON. */
export async function handle(fn: () => unknown | Promise<unknown>): Promise<Response> {
  try {
    return Response.json((await fn()) ?? { ok: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return Response.json({ error: /UNIQUE constraint failed: templates|ls_templates_name_key/.test(message) ? "A template with that name already exists" : message }, { status: 400 });
  }
}
