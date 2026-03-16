import { z } from "zod";

import { uuidLikeSchema } from "../common/uuid-like.schema";

// ТЗ раздел 6 пункт 3: CRUD категорий услуг и товаров
export const createCategoryRequestSchema = z.object({
  parentId: uuidLikeSchema.optional(),
  name: z.string().min(1),
  slug: z.string().min(1),
  kind: z.enum(["service", "product"]),
  isActive: z.boolean().optional(),
  // ТЗ раздел 6 пункт 4: настройка вопросов и логики квалификатора по категории
  qualifierConfig: z.record(z.string(), z.unknown()).optional(),
});

// ТЗ раздел 6 пункт 3: обновление категорий
export const updateCategoryRequestSchema = createCategoryRequestSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided",
  });

export const categoryIdParamSchema = uuidLikeSchema;
