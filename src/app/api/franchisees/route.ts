import { listAdminFranchisees } from "@/lib/control-room-admin-backend";
import { getControlRoomDataMode, getFranchisees } from "@/lib/lead-routing-store";

export async function GET() {
  const mode = getControlRoomDataMode();

  try {
    const franchisees = await listAdminFranchisees();
    if (franchisees.length > 0 || mode === "backend-only") {
      return Response.json(franchisees);
    }
  } catch {
    if (mode === "backend-only") {
      return Response.json(
        { code: "backend_admin_unavailable", message: "Backend franchisees are unavailable." },
        { status: 503 },
      );
    }
  }

  const franchisees = await getFranchisees();
  return Response.json(franchisees);
}
