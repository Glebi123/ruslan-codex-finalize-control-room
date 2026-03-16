import { Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";

import { DatabaseService } from "../database/database.service";
import type {
  CategorySummary,
  CreateCategoryRequest,
  UpdateCategoryRequest,
} from "./categories.types";

type CategoryRow = {
  id: string;
  parent_id: string | null;
  name: string;
  slug: string;
  kind: "service" | "product";
  is_active: boolean;
  qualifier_config: Record<string, unknown> | null;
};

@Injectable()
export class CategoriesService {
  constructor(private readonly databaseService: DatabaseService) {}

  // ТЗ раздел 6 пункт 3: список категорий услуг и товаров
  async listCategories(): Promise<CategorySummary[]> {
    const result = await this.databaseService.query<CategoryRow>(
      `
        SELECT
          id,
          parent_id::text,
          name,
          slug,
          kind::text AS kind,
          is_active,
          qualifier_config
        FROM categories
        ORDER BY name ASC
      `,
    );

    return result.rows.map(mapCategoryRow);
  }

  // ТЗ раздел 6 пункт 3: получение категории
  async getCategoryById(categoryId: string): Promise<CategorySummary> {
    const result = await this.databaseService.query<CategoryRow>(
      `
        SELECT
          id,
          parent_id::text,
          name,
          slug,
          kind::text AS kind,
          is_active,
          qualifier_config
        FROM categories
        WHERE id = $1
        LIMIT 1
      `,
      [categoryId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException({
        code: "CATEGORY_NOT_FOUND",
        categoryId,
      });
    }

    return mapCategoryRow(row);
  }

  // ТЗ раздел 6 пункт 3: создание категории
  async createCategory(input: CreateCategoryRequest): Promise<CategorySummary> {
    const categoryId = randomUUID();
    await this.databaseService.query(
      `
        INSERT INTO categories (
          id,
          parent_id,
          name,
          slug,
          kind,
          is_active,
          qualifier_config
        ) VALUES ($1, $2, $3, $4, $5::category_kind, $6, $7::jsonb)
      `,
      [
        categoryId,
        input.parentId ?? null,
        input.name.trim(),
        input.slug.trim(),
        input.kind,
        input.isActive ?? true,
        JSON.stringify(input.qualifierConfig ?? {}),
      ],
    );

    return this.getCategoryById(categoryId);
  }

  // ТЗ раздел 6 пункт 3: обновление категории
  async updateCategory(
    categoryId: string,
    patch: UpdateCategoryRequest,
  ): Promise<CategorySummary> {
    await this.getCategoryById(categoryId);

    await this.databaseService.query(
      `
        UPDATE categories
        SET
          parent_id = COALESCE($2, parent_id),
          name = COALESCE($3, name),
          slug = COALESCE($4, slug),
          kind = COALESCE($5::category_kind, kind),
          is_active = COALESCE($6, is_active),
          qualifier_config = COALESCE($7::jsonb, qualifier_config)
        WHERE id = $1
      `,
      [
        categoryId,
        patch.parentId ?? null,
        patch.name?.trim() ?? null,
        patch.slug?.trim() ?? null,
        patch.kind ?? null,
        patch.isActive ?? null,
        patch.qualifierConfig ? JSON.stringify(patch.qualifierConfig) : null,
      ],
    );

    return this.getCategoryById(categoryId);
  }

  // ТЗ раздел 6 пункт 3: удаление категории без физического delete
  async deactivateCategory(categoryId: string): Promise<CategorySummary> {
    await this.getCategoryById(categoryId);

    await this.databaseService.query(
      `
        UPDATE categories
        SET is_active = FALSE
        WHERE id = $1
      `,
      [categoryId],
    );

    return this.getCategoryById(categoryId);
  }
}

function mapCategoryRow(row: CategoryRow): CategorySummary {
  return {
    id: row.id,
    parentId: row.parent_id,
    name: row.name,
    slug: row.slug,
    kind: row.kind,
    isActive: row.is_active,
    qualifierConfig: row.qualifier_config ?? {},
  };
}
