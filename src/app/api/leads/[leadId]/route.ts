import { listAdminFranchisees, listAdminRoutingRules } from "@/lib/control-room-admin-backend";
import { listBackendLeads, updateBackendLead } from "@/lib/control-room-backend";
import {
  createApiErrorResponse,
  validateLeadPatch,
} from "@/lib/lead-routing-validation";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ leadId: string }> },
) {
  try {
    const { leadId } = await params;
    const payload = await request.json();
    const validation = validateLeadPatch(payload);

    if (!validation.success) {
      return createApiErrorResponse(validation);
    }

    if (validation.data.status && validation.data.status !== "AI completed") {
      return createApiErrorResponse(
        {
          success: false,
          code: "action_not_supported_in_live_backend",
          message: "Only handoff confirmation is available in live backend mode.",
        },
        503,
      );
    }

    const [franchisees, routingRules] = await Promise.all([
      listAdminFranchisees(),
      listAdminRoutingRules(),
    ]);
    const leads = await listBackendLeads(franchisees, routingRules);
    const lead = leads.find((item) => item.id === leadId || item.backendOrderId === leadId);

    if (!lead) {
      return createApiErrorResponse(
        {
          success: false,
          code: "lead_not_found",
          message: "Lead not found in live backend queue.",
        },
        404,
      );
    }

    const updatedLead = await updateBackendLead(lead, validation.data);
    if (!updatedLead) {
      return createApiErrorResponse(
        {
          success: false,
          code: "backend_lead_update_failed",
          message: "Live backend could not apply this lead update.",
        },
        503,
      );
    }

    return Response.json(updatedLead);
  } catch {
    return createApiErrorResponse(
      {
        success: false,
        code: "backend_lead_update_failed",
        message: "Live backend lead update is unavailable.",
      },
      503,
    );
  }
}
