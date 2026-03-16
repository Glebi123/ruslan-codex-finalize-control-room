import { getDashboardData } from "@/lib/lead-routing-store";

export async function GET() {
  const dashboard = await getDashboardData();
  return Response.json(dashboard);
}
