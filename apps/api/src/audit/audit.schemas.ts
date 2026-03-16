import { z } from "zod";

import { uuidLikeSchema } from "../common/uuid-like.schema";

export const auditLogListQuerySchema = z.object({
  actorUserId: uuidLikeSchema.optional(),
  actorRole: z
    .enum(["system", "client", "specialist", "sales_manager", "admin", "quality_control"])
    .optional(),
  action: z.string().min(1).optional(),
  entityType: z.string().min(1).optional(),
  entityId: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});
