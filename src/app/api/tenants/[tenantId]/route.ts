import {
  deactivateTenant,
  getTenant,
  updateTenant,
} from "@/lib/control-room-tenants-backend";

type RouteContext = {
  params: Promise<{
    tenantId: string;
  }>;
};

export async function GET(_: Request, context: RouteContext) {
  try {
    const { tenantId } = await context.params;
    const tenant = await getTenant(tenantId);
    return Response.json(tenant);
  } catch (error) {
    return Response.json(
      {
        message:
          error instanceof Error ? error.message : "Tenants backend unavailable.",
      },
      { status: 503 },
    );
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { tenantId } = await context.params;
    const body = await request.json();
    const tenant = await updateTenant(tenantId, body);
    return Response.json(tenant);
  } catch (error) {
    return Response.json(
      {
        message:
          error instanceof Error ? error.message : "Tenants backend unavailable.",
      },
      { status: 503 },
    );
  }
}

export async function DELETE(_: Request, context: RouteContext) {
  try {
    const { tenantId } = await context.params;
    const tenant = await deactivateTenant(tenantId);
    return Response.json(tenant);
  } catch (error) {
    return Response.json(
      {
        message:
          error instanceof Error ? error.message : "Tenants backend unavailable.",
      },
      { status: 503 },
    );
  }
}
