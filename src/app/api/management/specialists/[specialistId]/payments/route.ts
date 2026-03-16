import { NextResponse } from "next/server";
import { createManagedSpecialistPayment } from "@/lib/control-room-management-backend";

type RouteContext = {
  params: Promise<{
    specialistId: string;
  }>;
};

export async function POST(request: Request, context: RouteContext) {
  try {
    const { specialistId } = await context.params;
    const payload = await request.json();
    const payment = await createManagedSpecialistPayment(specialistId, payload);
    return NextResponse.json(payment, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to create specialist payment.";

    return NextResponse.json(
      {
        error: {
          code: "management_specialist_payment_failed",
          message,
        },
      },
      { status: 500 },
    );
  }
}
