import { z } from "zod";

import { uuidLikeSchema } from "../common/uuid-like.schema";

export const analyticsRangeQuerySchema = z.object({
  dateFrom: z.string().datetime().optional(),
  dateTo: z.string().datetime().optional(),
  cityId: uuidLikeSchema.optional(),
  categoryId: uuidLikeSchema.optional(),
  specialistId: uuidLikeSchema.optional(),
  interval: z.enum(["day", "week"]).optional(),
});
