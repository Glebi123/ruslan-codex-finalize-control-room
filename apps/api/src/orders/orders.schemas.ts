import { z } from "zod";

export const orderIntakeRequestSchema = z.object({
  clientId: z.string().min(1),
  categoryId: z.string().min(1),
  channel: z.enum(["site_whatsapp", "direct_call", "repeat_whatsapp", "mobile_app"]),
  title: z.string().min(1),
  description: z.string().min(1),
  cityId: z.string().min(1),
  street: z.string().min(1),
  fullAddress: z.string().min(1).optional(),
  preferredVisitAt: z.string().min(1).optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
});

export const createOrderRequestSchema = orderIntakeRequestSchema.extend({
  priceType: z.string().min(1).optional(),
  priceFrom: z.number().nonnegative().optional(),
  priceTo: z.number().nonnegative().optional(),
  fixedPrice: z.number().nonnegative().optional(),
  consultationPrice: z.number().nonnegative().optional(),
  firstOrderDiscountApplied: z.boolean().optional(),
  bonusReward: z.number().nonnegative().optional(),
});

export const updateOrderRequestSchema = z
  .object({
    title: z.string().min(1).optional(),
    description: z.string().min(1).optional(),
    street: z.string().min(1).optional(),
    fullAddress: z.string().min(1).optional(),
    preferredVisitAt: z.string().min(1).nullable().optional(),
    priceType: z.string().min(1).nullable().optional(),
    priceFrom: z.number().nonnegative().nullable().optional(),
    priceTo: z.number().nonnegative().nullable().optional(),
    fixedPrice: z.number().nonnegative().nullable().optional(),
    consultationPrice: z.number().nonnegative().nullable().optional(),
    bonusReward: z.number().nonnegative().nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required",
  });

export const cancelOrderRequestSchema = z.object({
  reason: z.string().min(1).optional(),
});

export const orderListQuerySchema = z.object({
  clientId: z.string().min(1).optional(),
  specialistId: z.string().min(1).optional(),
  categoryId: z.string().min(1).optional(),
  status: z
    .enum([
      "new",
      "in_progress",
      "awaiting_confirmation",
      "completed",
      "canceled",
      "missed",
      "refusal",
      "escalated_to_qc",
    ])
    .optional(),
  sourceChannel: z
    .enum(["site_whatsapp", "direct_call", "repeat_whatsapp", "mobile_app"])
    .optional(),
});

export const assignmentTypeSchema = z.enum([
  "lead",
  "call",
  "broadcast",
  "reassignment",
  "refusal_return",
]);

export const createAssignmentRequestSchema = z.object({
  specialistId: z.string().min(1).optional(),
  salesManagerId: z.string().min(1).optional(),
  assignmentType: assignmentTypeSchema,
  priority: z.number().int().min(0).optional(),
  respondByAt: z.string().min(1).optional(),
}).refine((value) => Boolean(value.specialistId || value.salesManagerId), {
  message: "specialistId or salesManagerId is required",
});

export const reassignAssignmentRequestSchema = z.object({
  nextSpecialistId: z.string().min(1).optional(),
  priority: z.number().int().min(0).optional(),
});

export const refusalAssignmentRequestSchema = z.object({
  reason: z.string().min(1),
  comment: z.string().min(1).optional(),
  nextSpecialistId: z.string().min(1).optional(),
  priority: z.number().int().min(0).optional(),
});

export const completeAssignmentItemSchema = z.object({
  title: z.string().min(1),
  priceAmount: z.number().min(0),
  warrantyDays: z.number().int().min(0),
});

export const completeAssignmentRequestSchema = z.object({
  items: z.array(completeAssignmentItemSchema).min(1),
});

export const createOrderMessageRequestSchema = z.object({
  authorUserId: z.string().min(1).optional(),
  authorRole: z.enum([
    "system",
    "client",
    "specialist",
    "sales_manager",
    "admin",
    "quality_control",
  ]),
  messageType: z.enum(["text", "system", "image", "video", "file"]).optional(),
  body: z.string().min(1),
});

export const createOrderReviewRequestSchema = z.object({
  clientId: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  comment: z.string().optional(),
});

export const createOrderAttachmentRequestSchema = z.object({
  messageId: z.string().min(1).optional(),
  uploadedByUserId: z.string().min(1).optional(),
  fileType: z.enum(["image", "video", "pdf", "audio", "other"]),
  originalName: z.string().min(1),
  mimeType: z.string().min(1),
  contentBase64: z.string().min(1),
});
