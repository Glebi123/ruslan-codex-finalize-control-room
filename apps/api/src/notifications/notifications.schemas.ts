import { z } from "zod";

export const createNotificationSchema = z.object({
  userId: z.string().min(1),
  notificationType: z.string().min(1),
  title: z.string().min(1),
  body: z.string().min(1),
  deliveryChannel: z.enum(["push", "sms", "whatsapp", "in_app"]),
});

export const registerDeviceTokenSchema = z.object({
  userId: z.string().min(1),
  devicePlatform: z.enum(["ios", "android", "web"]),
  deviceToken: z.string().min(1),
});

export const broadcastNotificationSchema = z.object({
  notificationType: z.string().min(1),
  title: z.string().min(1),
  body: z.string().min(1),
  deliveryChannel: z.enum(["push", "sms", "whatsapp", "in_app"]),
  categoryId: z.string().min(1).optional(),
  role: z
    .enum(["client", "specialist", "sales_manager", "admin", "quality_control"])
    .optional(),
  isActive: z.boolean().optional(),
});
