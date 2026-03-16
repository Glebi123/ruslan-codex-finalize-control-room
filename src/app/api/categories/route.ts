import {
  createQualificationCategory,
  listQualificationCategories,
} from "@/lib/control-room-categories-backend";

export async function GET() {
  try {
    const categories = await listQualificationCategories();
    return Response.json(categories);
  } catch (error) {
    return Response.json(
      {
        message:
          error instanceof Error ? error.message : "Categories backend unavailable.",
      },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const category = await createQualificationCategory(body);
    return Response.json(category);
  } catch (error) {
    return Response.json(
      {
        message:
          error instanceof Error ? error.message : "Categories backend unavailable.",
      },
      { status: 503 },
    );
  }
}
