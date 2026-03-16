import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { AppModule } from "../app.module";
import { AdminService } from "../admin/admin.service";
import { CategoriesService } from "../categories/categories.service";
import { DatabaseService } from "../database/database.service";

type TestContext = {
  categoryId: string | null;
  routingRuleId: string | null;
};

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

function assertCondition(condition: unknown, message: string) {
  if (!condition) {
    throw new Error(message);
  }
}

async function cleanup(databaseService: DatabaseService, context: TestContext) {
  if (context.routingRuleId) {
    await databaseService.query(`DELETE FROM routing_rules WHERE id = $1`, [context.routingRuleId]);
  }

  if (context.categoryId) {
    await databaseService.query(`DELETE FROM categories WHERE id = $1`, [context.categoryId]);
  }
}

async function main() {
  writeLine("Starting admin flow test...");

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
  });

  const categoriesService = app.get(CategoriesService);
  const adminService = app.get(AdminService);
  const databaseService = app.get(DatabaseService);

  const context: TestContext = {
    categoryId: null,
    routingRuleId: null,
  };

  let hasFailures = false;

  try {
    // ТЗ раздел 6 пункт 3: CRUD категорий услуг и товаров
    const createdCategory = await categoriesService.createCategory({
      name: "Admin Flow Test Category",
      slug: `admin-flow-${randomUUID().slice(0, 8)}`,
      kind: "service",
      isActive: true,
    });
    context.categoryId = createdCategory.id;

    assertCondition(createdCategory.name === "Admin Flow Test Category", "Category was not created");
    writeLine(`[PASS] TEST 1: Category created (${createdCategory.id})`);

    const updatedCategory = await categoriesService.updateCategory(createdCategory.id, {
      name: "Admin Flow Test Category Updated",
    });
    assertCondition(
      updatedCategory.name === "Admin Flow Test Category Updated",
      "Category update did not persist",
    );
    writeLine("[PASS] TEST 2: Category updated");

    const deactivatedCategory = await categoriesService.deactivateCategory(createdCategory.id);
    assertCondition(deactivatedCategory.isActive === false, "Category was not deactivated");
    writeLine("[PASS] TEST 3: Category deactivated");

    await databaseService.query(
      `
        INSERT INTO routing_rules (
          id,
          category_id,
          channel_type,
          strategy_code,
          priority_order,
          weight,
          is_active,
          settings_json,
          created_at
        ) VALUES (
          $1,
          $2,
          'whatsapp'::channel_type,
          'quota_share',
          1,
          100,
          TRUE,
          '{"threshold": 60}'::jsonb,
          NOW()
        )
      `,
      [randomUUID(), createdCategory.id],
    );

    const rulesAfterInsert = await databaseService.query<{ id: string }>(
      `
        SELECT id
        FROM routing_rules
        WHERE category_id = $1
        ORDER BY created_at DESC
        LIMIT 1
      `,
      [createdCategory.id],
    );
    context.routingRuleId = rulesAfterInsert.rows[0]?.id ?? null;

    assertCondition(context.routingRuleId, "Routing rule was not created for admin test");
    writeLine(`[PASS] TEST 4: Routing rule created (${context.routingRuleId})`);

    // ТЗ раздел 6 пункт 5: изменение логики распределения из админ-панели
    const updatedRule = await adminService.updateRoutingRule(context.routingRuleId!, {
      active: false,
      weight: 7,
      priorityOrder: 2,
      threshold: 75,
    });

    assertCondition(updatedRule.active === false, "Routing rule active flag was not updated");
    assertCondition(updatedRule.weight === 7, "Routing rule weight was not updated");
    assertCondition(updatedRule.priorityOrder === 2, "Routing rule priority was not updated");
    assertCondition(updatedRule.threshold === 75, "Routing rule threshold was not updated");
    writeLine("[PASS] TEST 5: Routing rule updated via admin service");

    const listedRules = await adminService.listRoutingRules();
    const matchedRule = listedRules.find((rule) => rule.id === context.routingRuleId);
    assertCondition(matchedRule, "Updated routing rule is missing from admin list");
    assertCondition(matchedRule?.active === false, "Listed routing rule active flag is incorrect");
    writeLine("[PASS] TEST 6: Routing rules list reflects update");
  } catch (error) {
    hasFailures = true;
    writeError(`[FAIL] ${error instanceof Error ? error.message : "Unknown admin flow error"}`);
  } finally {
    await cleanup(databaseService, context);
    await app.close();
    writeLine(hasFailures ? "❌ Tests failed" : "✅ All tests passed");
    process.exitCode = hasFailures ? 1 : 0;
  }
}

main().catch((error) => {
  writeError(`[FATAL] ${error instanceof Error ? error.message : "Unexpected fatal error"}`);
  process.exit(1);
});
