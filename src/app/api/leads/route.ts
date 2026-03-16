import { createLead, getControlRoomDataMode, listLeads } from "@/lib/lead-routing-store";
import {
  createApiErrorResponse,
  validateLeadSimulationInput,
} from "@/lib/lead-routing-validation";

export async function GET() {
  try {
    const leads = await listLeads();
    return Response.json(leads);
  } catch {
    if (getControlRoomDataMode() === "backend-only") {
      return Response.json(
        { code: "backend_leads_unavailable", message: "Backend leads are unavailable." },
        { status: 503 },
      );
    }

    throw new Error("Leads are unavailable");
  }
}

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const validation = validateLeadSimulationInput(payload, {
      requireNarrative: true,
    });

    if (!validation.success) {
      return createApiErrorResponse(validation);
    }

    const created = await createLead(validation.data);

    return Response.json(created, { status: 201 });
  } catch {
    if (getControlRoomDataMode() === "backend-only") {
      return createApiErrorResponse(
        {
          success: false,
          code: "backend_lead_create_failed",
          message: "Не удалось создать лид в backend-only режиме.",
        },
        503,
      );
    }

    return createApiErrorResponse({
      success: false,
      code: "invalid_lead_payload",
      message: "Не удалось прочитать данные для создания лида.",
    });
  }
}
