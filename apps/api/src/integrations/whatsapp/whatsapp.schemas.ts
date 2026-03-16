import { z } from "zod";

export const whatsappScenarioSchema = z.enum([
  "order_accepted",
  "app_invite",
  "call_followup",
  "qc_escalation",
]);

export const whatsappMessagePreviewSchema = z.object({
  scenario: whatsappScenarioSchema,
  customerName: z.string().min(1),
  phone: z.string().min(1),
  orderNumber: z.string().min(1).optional(),
  specialistName: z.string().min(1).optional(),
  appLink: z.string().min(1).optional(),
  discountLabel: z.string().min(1).optional(),
});

export const whatsappSendMessageSchema = z.object({
  phone: z.string().min(1),
  text: z.string().min(1),
});
