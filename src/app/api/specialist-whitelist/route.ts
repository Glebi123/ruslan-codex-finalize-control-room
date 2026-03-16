import { NextResponse } from "next/server";
import {
  createSpecialistWhitelistEntry,
  listSpecialistWhitelist,
} from "@/lib/control-room-specialist-whitelist-backend";

export async function GET() {
  try {
    const entries = await listSpecialistWhitelist();
    return NextResponse.json(entries);
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "backend_management_unavailable",
          message: "Specialist whitelist backend is unavailable.",
        },
      },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const entry = await createSpecialistWhitelistEntry(payload);
    return NextResponse.json(entry, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to create specialist whitelist entry.";

    return NextResponse.json(
      {
        error: {
          code: "specialist_whitelist_create_failed",
          message,
        },
      },
      { status: 500 },
    );
  }
}
