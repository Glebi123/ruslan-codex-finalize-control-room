import { Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";

import { DatabaseService } from "../database/database.service";
import { MinioService } from "../storage/minio.service";
import type {
  CreateDocumentTemplateRequest,
  DocumentTemplateSummary,
  GenerateOrderDocumentsRequest,
  StorageUploadRequest,
  UpdateDocumentTemplateRequest,
} from "./documents.types";

type DocumentTemplateRow = {
  id: string;
  template_name: string;
  document_type: string;
  body_html: string;
  variables_json: string[] | null;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
};

@Injectable()
export class DocumentsService {
  constructor(
    private readonly minioService: MinioService,
    private readonly databaseService: DatabaseService,
  ) {}

  generateOrderDocuments(input: GenerateOrderDocumentsRequest) {
    const total = input.items.reduce((sum, item) => sum + item.priceAmount, 0);

    return {
      orderNumber: input.orderNumber,
      totalAmount: total,
      completionAct: {
        type: "completion_act",
        html: this.renderCompletionAct(input, total),
      },
      warrantyCard: {
        type: "warranty_card",
        html: this.renderWarrantyCard(input),
      },
    };
  }

  async uploadOrderDocument(orderId: string, fileName: string, html: string) {
    return this.minioService.uploadDocumentHtml(`orders/${orderId}/${fileName}`, html);
  }

  async uploadSpecialistDocument(
    specialistId: string,
    fileName: string,
    input: StorageUploadRequest,
  ) {
    return this.minioService.uploadDocumentBase64(
      `specialists/${specialistId}/${fileName}`,
      input.contentBase64,
      input.mimeType,
    );
  }

  async getDownloadUrl(storageBucket: string, storageKey: string) {
    const downloadUrl = await this.minioService.getDocumentDownloadUrl(
      storageBucket,
      storageKey,
    );

    return {
      storageBucket,
      storageKey,
      downloadUrl,
    };
  }

  // ТЗ раздел 5.1 пункт 4: список шаблонов документов
  async listDocumentTemplates(): Promise<DocumentTemplateSummary[]> {
    const result = await this.databaseService.query<DocumentTemplateRow>(
      `
        SELECT
          id,
          template_name,
          document_type,
          body_html,
          variables_json,
          is_active,
          created_at,
          updated_at
        FROM document_templates
        ORDER BY updated_at DESC, template_name ASC
      `,
    );

    return result.rows.map(mapDocumentTemplateRow);
  }

  // ТЗ раздел 5.1 пункт 4: создание шаблона документа
  async createDocumentTemplate(
    input: CreateDocumentTemplateRequest,
  ): Promise<DocumentTemplateSummary> {
    const templateId = randomUUID();

    await this.databaseService.query(
      `
        INSERT INTO document_templates (
          id,
          template_name,
          document_type,
          body_html,
          variables_json,
          is_active
        ) VALUES ($1, $2, $3, $4, $5::jsonb, $6)
      `,
      [
        templateId,
        input.templateName.trim(),
        input.documentType.trim(),
        input.bodyHtml,
        JSON.stringify(input.variables ?? []),
        input.isActive ?? true,
      ],
    );

    return this.getDocumentTemplateById(templateId);
  }

  // ТЗ раздел 5.1 пункт 4: обновление шаблона документа
  async updateDocumentTemplate(
    templateId: string,
    patch: UpdateDocumentTemplateRequest,
  ): Promise<DocumentTemplateSummary> {
    await this.getDocumentTemplateById(templateId);

    await this.databaseService.query(
      `
        UPDATE document_templates
        SET
          template_name = COALESCE($2, template_name),
          document_type = COALESCE($3, document_type),
          body_html = COALESCE($4, body_html),
          variables_json = COALESCE($5::jsonb, variables_json),
          is_active = COALESCE($6, is_active),
          updated_at = NOW()
        WHERE id = $1
      `,
      [
        templateId,
        patch.templateName?.trim() ?? null,
        patch.documentType?.trim() ?? null,
        patch.bodyHtml ?? null,
        patch.variables ? JSON.stringify(patch.variables) : null,
        patch.isActive ?? null,
      ],
    );

    return this.getDocumentTemplateById(templateId);
  }

  // ТЗ раздел 5.1 пункт 4: деактивация шаблона документа
  async deactivateDocumentTemplate(
    templateId: string,
  ): Promise<DocumentTemplateSummary> {
    await this.getDocumentTemplateById(templateId);

    await this.databaseService.query(
      `
        UPDATE document_templates
        SET is_active = FALSE, updated_at = NOW()
        WHERE id = $1
      `,
      [templateId],
    );

    return this.getDocumentTemplateById(templateId);
  }

  async getDocumentTemplateById(
    templateId: string,
  ): Promise<DocumentTemplateSummary> {
    const result = await this.databaseService.query<DocumentTemplateRow>(
      `
        SELECT
          id,
          template_name,
          document_type,
          body_html,
          variables_json,
          is_active,
          created_at,
          updated_at
        FROM document_templates
        WHERE id = $1
        LIMIT 1
      `,
      [templateId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException({
        code: "DOCUMENT_TEMPLATE_NOT_FOUND",
        templateId,
      });
    }

    return mapDocumentTemplateRow(row);
  }

  // ТЗ раздел 4.4.1: акт выполненных работ
  private renderCompletionAct(input: GenerateOrderDocumentsRequest, total: number) {
    const rows = input.items
      .map(
        (item) =>
          `<tr><td>${item.title}</td><td>${item.priceAmount.toFixed(2)}</td><td>${item.warrantyDays}</td></tr>`,
      )
      .join("");

    return [
      "<!doctype html>",
      "<html><body>",
      "<h1>Акт выполненных работ</h1>",
      `<p>Заказ: ${input.orderNumber}</p>`,
      `<p>Клиент: ${input.clientName}</p>`,
      `<p>Специалист: ${input.specialistName}</p>`,
      `<p>Адрес: ${input.address}</p>`,
      `<p>Дата: ${input.completedAt}</p>`,
      '<table border="1" cellspacing="0" cellpadding="6">',
      "<thead><tr><th>Позиция</th><th>Цена</th><th>Гарантия (дни)</th></tr></thead>",
      `<tbody>${rows}</tbody>`,
      "</table>",
      `<p>Итого: ${total.toFixed(2)}</p>`,
      "</body></html>",
    ].join("");
  }

  // ТЗ раздел 4.4.1: гарантийный талон
  private renderWarrantyCard(input: GenerateOrderDocumentsRequest) {
    const rows = input.items
      .map(
        (item) =>
          `<tr><td>${item.title}</td><td>${item.warrantyDays}</td></tr>`,
      )
      .join("");

    return [
      "<!doctype html>",
      "<html><body>",
      "<h1>Гарантийный талон</h1>",
      `<p>Заказ: ${input.orderNumber}</p>`,
      `<p>Клиент: ${input.clientName}</p>`,
      `<p>Специалист: ${input.specialistName}</p>`,
      '<table border="1" cellspacing="0" cellpadding="6">',
      "<thead><tr><th>Позиция</th><th>Гарантия (дни)</th></tr></thead>",
      `<tbody>${rows}</tbody>`,
      "</table>",
      "</body></html>",
    ].join("");
  }
}

function mapDocumentTemplateRow(
  row: DocumentTemplateRow,
): DocumentTemplateSummary {
  return {
    id: row.id,
    templateName: row.template_name,
    documentType: row.document_type,
    bodyHtml: row.body_html,
    variables: row.variables_json ?? [],
    isActive: row.is_active,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}
