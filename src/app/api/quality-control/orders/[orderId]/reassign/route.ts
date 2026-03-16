import { reassignQualityControlOrder } from "@/lib/control-room-insights-backend";

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    const body = (await request.json()) as { specialistId: string; comment?: string };
    const { orderId } = await context.params;
    const result = await reassignQualityControlOrder(orderId, body.specialistId, body.comment);
    return Response.json(result);
  } catch (error) {
    return Response.json(
      {
        error: {
          code: "QUALITY_CONTROL_REASSIGN_FAILED",
          message: error instanceof Error ? error.message : "Unable to reassign order.",
        },
      },
      { status: 500 },
    );
  }
}
