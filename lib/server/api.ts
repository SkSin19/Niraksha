import { connection } from "next/server";

/** Wraps a route handler: always request-time (never prerendered), JSON errors. */
export async function handle<T>(fn: () => Promise<T> | T, status = 200): Promise<Response> {
  await connection();
  try {
    const data = await fn();
    return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const code = /not found/i.test(msg) ? 404 : /required|unknown|only|already|no open|re-open|cannot|valid|looks wrong|must be/i.test(msg) ? 400 : 500;
    if (code === 500) console.error("[niriksha]", e);
    return Response.json({ error: msg }, { status: code });
  }
}

export async function body<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new Error("A JSON body is required");
  }
}
