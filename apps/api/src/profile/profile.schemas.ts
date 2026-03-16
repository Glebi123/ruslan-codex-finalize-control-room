import { z } from "zod";

import { uuidLikeSchema } from "../common/uuid-like.schema";

export const updateClientProfileRequestSchema = z
  .object({
    fullName: z.string().trim().min(1).max(255).optional(),
    email: z.string().trim().email().max(255).nullable().optional(),
    cityId: uuidLikeSchema.nullable().optional(),
    defaultAddress: z.string().trim().min(1).max(500).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided.",
  });

export const requestClientPhoneChangeSchema = z.object({
  newPhone: z.string().min(1),
});

export const confirmClientPhoneChangeSchema = z.object({
  newPhone: z.string().min(1),
  code: z.string().trim().length(6),
});
