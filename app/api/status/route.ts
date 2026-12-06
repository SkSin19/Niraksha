// Training progress. Answers immediately (does not wait for the models), so the
// boot overlay and the retrain banner can show real progress.
import { handle } from "@/lib/server/api";
import { getState, trainingStatus } from "@/lib/server/store";

export async function GET() {
  return handle(() => {
    // make sure boot has started, but do not wait for it
    getState().catch(() => {});
    return trainingStatus();
  });
}
