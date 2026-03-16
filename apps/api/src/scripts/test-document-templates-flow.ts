import "reflect-metadata";

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { NestFactory } from "@nestjs/core";

import { AppModule } from "../app.module";
import { DatabaseService } from "../database/database.service";
import { DocumentsService } from "../documents/documents.service";

function loadLocalEnv() {
  const envPath = resolve(__dirname, "../../.env");
  const envContent = readFileSync(envPath, "utf8");

  for (const rawLine of envContent.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const separatorIndex = line.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    const rawValue = line.slice(separatorIndex + 1).trim();
    const value = rawValue.replace(/^"(.*)"$/, "$1");

    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

loadLocalEnv();

function writeLine(message: string) {
  process.stdout.write(`${message}\n`);
}

function writeError(message: string) {
  process.stderr.write(`${message}\n`);
}

async function main() {
  writeLine("Starting document templates flow test...");

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
  });

  const documentsService = app.get(DocumentsService);
  const databaseService = app.get(DatabaseService);

  let templateId: string | null = null;
  let hasFailure = false;

  try {
    // ТЗ раздел 5.1 пункт 4: создание шаблона документа
    const created = await documentsService.createDocumentTemplate({
      templateName: "Test Service Contract",
      documentType: "contract",
      bodyHtml: "<html><body><h1>{{clientName}}</h1></body></html>",
      variables: ["clientName", "specialistName"],
    });
    templateId = created.id;
    writeLine(`[PASS] TEST 1: Template created (${templateId})`);

    const updated = await documentsService.updateDocumentTemplate(templateId, {
      templateName: "Updated Service Contract",
      isActive: true,
    });

    if (updated.templateName !== "Updated Service Contract") {
      hasFailure = true;
      writeError("[FAIL] Template must be updated");
    } else {
      writeLine("[PASS] TEST 2: Template updated");
    }

    const listed = await documentsService.listDocumentTemplates();
    if (!listed.some((item) => item.id === templateId)) {
      hasFailure = true;
      writeError("[FAIL] Template must be returned in list");
    } else {
      writeLine("[PASS] TEST 3: Template returned in list");
    }

    // ТЗ раздел 4.4.1: генерация акта и гарантийного талона
    const generated = documentsService.generateOrderDocuments({
      orderNumber: "ECO-DOC-TEST",
      clientName: "Тестовый клиент",
      specialistName: "Тестовый специалист",
      address: "Алматы, Абая 10",
      completedAt: "2026-03-12T12:00:00.000Z",
      items: [
        {
          title: "Диагностика",
          priceAmount: 5000,
          warrantyDays: 30,
        },
        {
          title: "Замена детали",
          priceAmount: 12000,
          warrantyDays: 90,
        },
      ],
    });

    if (
      generated.totalAmount !== 17000 ||
      !generated.completionAct.html.includes("Акт выполненных работ") ||
      !generated.warrantyCard.html.includes("Гарантийный талон")
    ) {
      hasFailure = true;
      writeError("[FAIL] Order documents must be generated correctly");
    } else {
      writeLine("[PASS] TEST 4: Completion act and warranty card generated");
    }

    const deactivated = await documentsService.deactivateDocumentTemplate(templateId);
    if (deactivated.isActive !== false) {
      hasFailure = true;
      writeError("[FAIL] Template must be deactivated");
    } else {
      writeLine("[PASS] TEST 5: Template deactivated");
    }
  } finally {
    if (templateId) {
      await databaseService.query(`DELETE FROM document_templates WHERE id = $1`, [
        templateId,
      ]);
    }
  }

  if (hasFailure) {
    void app.close();
    writeError("❌ Tests failed");
    process.exit(1);
    return;
  }

  void app.close();
  writeLine("✅ All tests passed");
  process.exit(0);
}

void main().catch((error) => {
  writeError(`[FATAL] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
