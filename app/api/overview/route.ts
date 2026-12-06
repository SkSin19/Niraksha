import { handle } from "@/lib/server/api";
import { getState, overview } from "@/lib/server/store";

export async function GET() {
  return handle(async () => overview(await getState()));
}
