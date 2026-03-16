import { cancelQualityControlOrder } from "@/lib/control-room-insights-backend";

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    const body = (await request.json()) as { reason: string };
    const { orderId } = await context.params;
    const result = await cancelQualityControlOrder(orderId, body.reason);
    return Response.json(result);
  } catch (error) {
    return Response.json(
      {
        error: {
          code: "QUALITY_CONTROL_CANCEL_FAILED",
          message: error instanceof Error ? error.message : "Unable to cancel order.",
        },
      },
      { status: 500 },
    );
  }
}
