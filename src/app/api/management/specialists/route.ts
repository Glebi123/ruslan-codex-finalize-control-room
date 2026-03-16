import { NextResponse } from "next/server";
import { listManagedSpecialists } from "@/lib/control-room-management-backend";

export async function GET() {
  try {
    const specialists = await listManagedSpecialists();
    return NextResponse.json(specialists);
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "backend_management_specialists_unavailable",
          message: "Managed specialists backend is unavailable.",
        },
      },
      { status: 503 },
    );
  }
}
