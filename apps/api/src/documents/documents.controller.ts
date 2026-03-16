import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from "@nestjs/common";

import {
  createDocumentTemplateSchema,
  generateOrderDocumentsSchema,
  updateDocumentTemplateSchema,
} from "./documents.schemas";
import { DocumentsService } from "./documents.service";

@Controller("documents")
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Get("templates")
  listTemplates() {
    return this.documentsService.listDocumentTemplates();
  }

  @Post("generate-order-documents")
  generate(@Body() body: unknown) {
    const parsed = generateOrderDocumentsSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "DOCUMENTS_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.documentsService.generateOrderDocuments(parsed.data);
  }

  @Post("templates")
  createTemplate(@Body() body: unknown) {
    const parsed = createDocumentTemplateSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "DOCUMENT_TEMPLATE_CREATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.documentsService.createDocumentTemplate(parsed.data);
  }

  @Patch("templates/:templateId")
  updateTemplate(@Param("templateId") templateId: string, @Body() body: unknown) {
    const parsed = updateDocumentTemplateSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "DOCUMENT_TEMPLATE_UPDATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.documentsService.updateDocumentTemplate(templateId, parsed.data);
  }

  @Delete("templates/:templateId")
  deactivateTemplate(@Param("templateId") templateId: string) {
    return this.documentsService.deactivateDocumentTemplate(templateId);
  }
}
