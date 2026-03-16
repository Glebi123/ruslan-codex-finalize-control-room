import { updateAdminRoutingRule } from "@/lib/control-room-admin-backend";
import {
  createApiErrorResponse,
  validateRoutingRulePatch,
} from "@/lib/lead-routing-validation";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ ruleId: string }> },
) {
  try {
    const { ruleId } = await params;
    const payload = await request.json();
    const validation = validateRoutingRulePatch(payload);

    if (!validation.success) {
      return createApiErrorResponse(validation);
    }

    try {
      const rule = await updateAdminRoutingRule(ruleId, validation.data);
      return Response.json(rule);
    } catch {
      return createApiErrorResponse(
        {
          success: false,
          code: "backend_admin_unavailable",
          message: "Backend routing rule mutation is unavailable.",
        },
        503,
      );
    }
  } catch {
    return createApiErrorResponse({
      success: false,
      code: "invalid_rule_patch",
      message: "Не удалось обновить правило.",
    });
  }
}
