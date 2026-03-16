import { z } from "zod";

export const specialistApprovalPatchSchema = z
  .object({
    isApproved: z.boolean().optional(),
    isOnTestPeriod: z.boolean().optional(),
    testPeriodEndAt: z.string().min(1).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided",
  });

export const specialistDocumentCreateSchema = z.object({
  documentType: z.enum(["contract", "supplementary_agreement", "other"]),
  storageBucket: z.string().min(1),
  storageKey: z.string().min(1),
});

export const specialistDocumentUploadSchema = z.object({
  documentType: z.enum(["contract", "supplementary_agreement", "other"]),
  fileName: z.string().min(1),
  contentBase64: z.string().min(1),
  mimeType: z.string().min(1),
});

export const specialistPaymentCreateSchema = z.object({
  categoryId: z.string().min(1),
  siteLabel: z.string().min(1).optional(),
  amount: z.number().positive(),
  cashboxLabel: z.string().min(1).optional(),
  paidAt: z.string().min(1),
  periodStartAt: z.string().min(1).nullable().optional(),
  periodEndAt: z.string().min(1).nullable().optional(),
});

export const specialistWhitelistCreateSchema = z.object({
  phone: z.string().min(1),
  cityId: z.string().min(1).nullable().optional(),
  note: z.string().min(1).optional(),
  categories: z
    .array(
      z.object({
        categoryId: z.string().min(1),
        monthlyFeeAmount: z.number().nonnegative().optional(),
        leadSharePercent: z.number().nonnegative().optional(),
        callSharePercent: z.number().nonnegative().optional(),
        isTestPeriod: z.boolean().optional(),
        testPeriodEndAt: z.string().min(1).nullable().optional(),
      }),
    )
    .default([]),
});

export const qualityControlReturnSchema = z.object({
  comment: z.string().min(1).optional(),
});

export const qualityControlCancelSchema = z.object({
  reason: z.string().min(1),
});

export const qualityControlReassignSchema = z.object({
  specialistId: z.string().min(1),
  comment: z.string().min(1).optional(),
  priority: z.number().int().min(0).optional(),
});
