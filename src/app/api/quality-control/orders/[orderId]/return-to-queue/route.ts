import { returnQualityControlOrderToQueue } from "@/lib/control-room-insights-backend";

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    const body = (await request.json().catch(() => ({}))) as { comment?: string };
    const { orderId } = await context.params;
    const result = await returnQualityControlOrderToQueue(orderId, body.comment);
    return Response.json(result);
  } catch (error) {
    return Response.json(
      {
        error: {
          code: "QUALITY_CONTROL_RETURN_FAILED",
          message: error instanceof Error ? error.message : "Unable to return order to queue.",
        },
      },
      { status: 500 },
    );
  }
}
