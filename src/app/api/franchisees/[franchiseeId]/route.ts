import { updateAdminFranchisee } from "@/lib/control-room-admin-backend";
import {
  createApiErrorResponse,
  validateFranchiseePatch,
} from "@/lib/lead-routing-validation";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ franchiseeId: string }> },
) {
  try {
    const { franchiseeId } = await params;
    const payload = await request.json();
    const validation = validateFranchiseePatch(payload);

    if (!validation.success) {
      return createApiErrorResponse(validation);
    }

    try {
      const franchisee = await updateAdminFranchisee(franchiseeId, validation.data);
      return Response.json(franchisee);
    } catch {
      return createApiErrorResponse(
        {
          success: false,
          code: "backend_admin_unavailable",
          message: "Backend franchisee mutation is unavailable.",
        },
        503,
      );
    }
  } catch {
    return createApiErrorResponse({
      success: false,
      code: "invalid_franchisee_patch",
      message: "Не удалось обновить франчайзи.",
    });
  }
}
