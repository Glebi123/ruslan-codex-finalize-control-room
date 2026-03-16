import {
  createDocumentTemplate,
  listDocumentTemplates,
} from "@/lib/control-room-document-templates-backend";

export async function GET() {
  const templates = await listDocumentTemplates();
  return Response.json(templates);
}

export async function POST(request: Request) {
  const body = await request.json();
  const template = await createDocumentTemplate(body);
  return Response.json(template);
}
