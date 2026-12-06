import { handle } from "@/lib/server/api";
import { allFeeders, getState } from "@/lib/server/store";

export async function GET() {
  return handle(async () => allFeeders(await getState()));
}
