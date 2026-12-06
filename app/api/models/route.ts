import { handle } from "@/lib/server/api";
import { getState } from "@/lib/server/store";

export async function GET() {
  return handle(async () => {
    const st = await getState();
    return {
      status: st.status,
      version: st.models.version,
      trainedAt: st.models.trainedAt,
      metrics: st.models.metrics,
      history: st.history,
      pendingResults: st.pending,
      conformal: st.models.beQ,
    };
  });
}
