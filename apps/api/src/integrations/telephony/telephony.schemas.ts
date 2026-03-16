import { z } from "zod";

export const telephonyEscalationSchema = z.object({
  orderId: z.string().min(1),
  missedAttempts: z.number().int().min(0),
  currentSpecialistId: z.string().min(1).optional(),
});

export const maskedCallPreviewSchema = z.object({
  orderId: z.string().min(1),
  specialistId: z.string().min(1),
  clientId: z.string().min(1),
  specialistPhoneMasked: z.string().min(1),
});

export const createOrderFromCallSchema = z.object({
  clientPhone: z.string().min(1),
  clientName: z.string().min(1).optional(),
  categoryId: z.string().min(1),
  cityId: z.string().min(1),
  transcript: z.string().min(1),
  specialistId: z.string().min(1).optional(),
  provider: z.string().min(1).optional(),
  providerCallId: z.string().min(1).optional(),
  maskedNumber: z.string().min(1).optional(),
  recordingUrl: z.string().url().optional(),
  startedAt: z.string().min(1).optional(),
  endedAt: z.string().min(1).optional(),
  durationSeconds: z.number().int().min(0).optional(),
  useOpenAi: z.boolean().optional(),
});

export const completedCallWebhookSchema = z.object({
  provider: z.string().min(1).optional(),
  providerCallId: z.string().min(1).optional(),
  clientPhone: z.string().min(1),
  clientName: z.string().min(1).optional(),
  categoryId: z.string().min(1),
  cityId: z.string().min(1),
  transcript: z.string().min(1),
  specialistId: z.string().min(1).optional(),
  maskedNumber: z.string().min(1).optional(),
  recordingUrl: z.string().url().optional(),
  startedAt: z.string().min(1).optional(),
  endedAt: z.string().min(1).optional(),
  durationSeconds: z.number().int().min(0).optional(),
  useOpenAi: z.boolean().optional(),
});
