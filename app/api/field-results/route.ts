import { body, handle } from "@/lib/server/api";
import { getState, recordResults, type ResultRequest } from "@/lib/server/store";

export async function GET() {
  return handle(async () => {
    const st = await getState();
    return { results: st.results, pending: st.pending };
  });
}

export async function POST(req: Request) {
  const input = await body<ResultRequest>(req).catch(() => ({}) as ResultRequest);
  return handle(async () => recordResults(await getState(), input), 201);
}
