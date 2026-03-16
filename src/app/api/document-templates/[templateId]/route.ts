import {
  deactivateDocumentTemplate,
  updateDocumentTemplate,
} from "@/lib/control-room-document-templates-backend";

type RouteContext = {
  params: Promise<{
    templateId: string;
  }>;
};

export async function PATCH(request: Request, context: RouteContext) {
  const { templateId } = await context.params;
  const body = await request.json();
  const template = await updateDocumentTemplate(templateId, body);
  return Response.json(template);
}

export async function DELETE(_: Request, context: RouteContext) {
  const { templateId } = await context.params;
  const template = await deactivateDocumentTemplate(templateId);
  return Response.json(template);
}
