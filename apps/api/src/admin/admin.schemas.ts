import { z } from "zod";

export const adminRoutingRulePatchSchema = z
  .object({
    active: z.boolean().optional(),
    weight: z.number().int().min(0).max(20).optional(),
    priorityOrder: z.number().int().min(1).max(20).optional(),
    threshold: z.number().int().min(40).max(95).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided",
  });

export const adminFranchiseePatchSchema = z
  .object({
    active: z.boolean().optional(),
    loadPercent: z.number().int().min(0).max(100).optional(),
    slaMinutes: z.number().int().min(1).max(240).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided",
  });
