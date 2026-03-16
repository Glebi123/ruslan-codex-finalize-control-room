import { listAdminRoutingRules } from "@/lib/control-room-admin-backend";
import { getControlRoomDataMode, getRoutingRules } from "@/lib/lead-routing-store";

export async function GET() {
  const mode = getControlRoomDataMode();

  try {
    const rules = await listAdminRoutingRules();
    if (rules.length > 0 || mode === "backend-only") {
      return Response.json(rules);
    }
  } catch {
    if (mode === "backend-only") {
      return Response.json(
        { code: "backend_admin_unavailable", message: "Backend routing rules are unavailable." },
        { status: 503 },
      );
    }
  }

  const rules = await getRoutingRules();
  return Response.json(rules);
}
