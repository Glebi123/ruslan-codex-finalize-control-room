import { NextResponse } from "next/server";
import { deactivateSpecialistWhitelistEntry } from "@/lib/control-room-specialist-whitelist-backend";

type RouteContext = {
  params: Promise<{
    entryId: string;
  }>;
};

export async function PATCH(_request: Request, context: RouteContext) {
  try {
    const { entryId } = await context.params;
    const entry = await deactivateSpecialistWhitelistEntry(entryId);
    return NextResponse.json(entry);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to deactivate specialist whitelist entry.";

    return NextResponse.json(
      {
        error: {
          code: "specialist_whitelist_deactivate_failed",
          message,
        },
      },
      { status: 500 },
    );
  }
}
