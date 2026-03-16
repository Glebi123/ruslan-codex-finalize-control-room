import { z } from "zod";

export const routingStrategyCodeSchema = z.enum([
  "queue",
  "quota_share",
  "fastest_response",
  "rating",
  "geolocation",
  "recent_online",
]);

export const intakeChannelSchema = z.enum([
  "site_whatsapp",
  "direct_call",
  "repeat_whatsapp",
  "mobile_app",
]);

export const routingRuleInputSchema = z.object({
  strategyCode: routingStrategyCodeSchema,
  priorityOrder: z.number().int().min(1),
  weight: z.number().int().min(1),
  isActive: z.boolean(),
});

export const routingCandidateInputSchema = z.object({
  specialistId: z.string().min(1),
  displayName: z.string().min(1),
  categoryIds: z.array(z.string().min(1)).min(1),
  cityId: z.string().min(1),
  rating: z.number().min(0).max(5),
  distanceKm: z.number().min(0).nullable(),
  lastSeenMinutes: z.number().int().min(0).nullable(),
  acceptedOrdersCount: z.number().int().min(0),
  acceptedCallsCount: z.number().int().min(0),
  targetLeadSharePercent: z.number().min(0).max(100),
  targetCallSharePercent: z.number().min(0).max(100),
  actualLeadSharePercent: z.number().min(0).max(100),
  actualCallSharePercent: z.number().min(0).max(100),
  lastResponseSeconds: z.number().int().min(0).nullable(),
  isApproved: z.boolean(),
  isOnlineRecently: z.boolean(),
});

export const routingRequestSchema = z.object({
  channel: intakeChannelSchema,
  categoryId: z.string().min(1),
  cityId: z.string().min(1),
  orderId: z.string().min(1).optional(),
  clientId: z.string().min(1).optional(),
  latitude: z.number().nullable().optional(),
  longitude: z.number().nullable().optional(),
  candidates: z.array(routingCandidateInputSchema).optional(),
  rules: z.array(routingRuleInputSchema).optional(),
});

export type RoutingRequestDto = z.infer<typeof routingRequestSchema>;
