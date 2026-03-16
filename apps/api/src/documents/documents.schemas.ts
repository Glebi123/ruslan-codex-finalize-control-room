import { z } from "zod";

export const completionItemSchema = z.object({
  title: z.string().min(1),
  priceAmount: z.number().min(0),
  warrantyDays: z.number().int().min(0),
});

export const generateOrderDocumentsSchema = z.object({
  orderNumber: z.string().min(1),
  clientName: z.string().min(1),
  specialistName: z.string().min(1),
  address: z.string().min(1),
  completedAt: z.string().min(1),
  items: z.array(completionItemSchema).min(1),
});

export const createDocumentTemplateSchema = z.object({
  templateName: z.string().min(1),
  documentType: z.string().min(1),
  bodyHtml: z.string().min(1),
  variables: z.array(z.string().min(1)).optional(),
  isActive: z.boolean().optional(),
});

export const updateDocumentTemplateSchema = createDocumentTemplateSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field must be provided",
  });
