import {
  deactivateQualificationCategory,
  getQualificationCategory,
  updateQualificationCategory,
} from "@/lib/control-room-categories-backend";

type RouteContext = {
  params: Promise<{
    categoryId: string;
  }>;
};

export async function GET(_: Request, context: RouteContext) {
  try {
    const { categoryId } = await context.params;
    const category = await getQualificationCategory(categoryId);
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

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { categoryId } = await context.params;
    const body = await request.json();
    const category = await updateQualificationCategory(categoryId, body);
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

export async function DELETE(_: Request, context: RouteContext) {
  try {
    const { categoryId } = await context.params;
    const category = await deactivateQualificationCategory(categoryId);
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
