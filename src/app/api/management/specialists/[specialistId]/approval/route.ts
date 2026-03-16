import { NextResponse } from "next/server";
import { updateManagedSpecialistApproval } from "@/lib/control-room-management-backend";

type RouteContext = {
  params: Promise<{
    specialistId: string;
  }>;
};

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { specialistId } = await context.params;
    const payload = await request.json();
    const updated = await updateManagedSpecialistApproval(specialistId, payload);
    return NextResponse.json(updated);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update specialist approval.";

    return NextResponse.json(
      {
        error: {
          code: "management_specialist_approval_failed",
          message,
        },
      },
      { status: 500 },
    );
  }
}
