import { endpoint } from "../../../../lib/services/http.mjs";
import { reconcile } from "../../../../lib/services/reconix.mjs";
export const POST = endpoint(reconcile);
export const dynamic = "force-dynamic";
export function GET() {
  return Response.json({
    version: 1,
    method: "POST",
    demo: "/lab/reconix/index.html",
    contentType: "application/json",
    maxBytes: 196608,
  });
}
