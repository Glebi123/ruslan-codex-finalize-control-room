import { z } from "zod";

import { uuidLikeSchema } from "../common/uuid-like.schema";

// ТЗ раздел 4.2: CRUD арендаторов
export const createTenantRequestSchema = z.object({
  fullName: z.string().min(1),
  phone: z.string().min(1),
  email: z.string().email().optional(),
  cityId: uuidLikeSchema.optional(),
  description: z.string().optional(),
  isApproved: z.boolean().optional(),
  isOnTestPeriod: z.boolean().optional(),
  testPeriodEndAt: z.string().min(1).optional(),
});

// ТЗ раздел 4.2: обновление арендаторов
export const updateTenantRequestSchema = createTenantRequestSchema
  .extend({
    isActive: z.boolean().optional(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided",
  });

export const tenantIdParamSchema = uuidLikeSchema;
