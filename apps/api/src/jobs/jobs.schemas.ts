import { z } from "zod";

export const schedulePaymentReminderSchema = z.object({
  userId: z.string().min(1),
  amount: z.number().positive(),
  categoryLabel: z.string().min(1),
  runAt: z.string().min(1),
});

export const scheduleTestPeriodReminderSchema = z.object({
  userId: z.string().min(1),
  endsAt: z.string().min(1),
  runAt: z.string().min(1),
});
