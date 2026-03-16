import { createTenant, listTenants } from "@/lib/control-room-tenants-backend";

export async function GET() {
  try {
    const tenants = await listTenants();
    return Response.json(tenants);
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

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const tenant = await createTenant(body);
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
