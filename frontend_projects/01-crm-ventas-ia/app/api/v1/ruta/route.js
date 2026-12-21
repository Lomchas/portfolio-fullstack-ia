import { endpoint } from "../../../../lib/services/http.mjs";
import { solveRoute } from "../../../../lib/services/ruta.mjs";
export const POST = endpoint(solveRoute);
export const dynamic = "force-dynamic";
export function GET() {
  return Response.json({
    version: 1,
    method: "POST",
    demo: "/lab/ruta/index.html",
    contentType: "application/json",
    maxBytes: 196608,
  });
}
