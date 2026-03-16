import { z } from "zod";

export const userRoleSchema = z.enum([
  "client",
  "specialist",
  "sales_manager",
  "admin",
  "quality_control",
]);

export const sessionLoginRequestSchema = z.object({
  userId: z.string().min(1),
  role: userRoleSchema,
  phone: z.string().min(1),
  fullName: z.string().min(1),
});

export const whatsappOtpRequestSchema = z.object({
  phone: z.string().min(1),
  role: userRoleSchema,
  fullName: z.string().trim().optional(),
  cityId: z.string().trim().optional(),
});

export const smsOtpRequestSchema = z.object({
  phone: z.string().min(1),
  role: userRoleSchema,
  fullName: z.string().trim().optional(),
  cityId: z.string().trim().optional(),
});

export const whatsappOtpVerifySchema = z.object({
  phone: z.string().min(1),
  role: userRoleSchema,
  code: z.string().trim().length(6),
  fullName: z.string().trim().optional(),
});

export const smsOtpVerifySchema = whatsappOtpVerifySchema;

export const specialistPasswordSetupSchema = z.object({
  phone: z.string().min(1),
  code: z.string().trim().length(6),
  password: z.string().min(8).max(128),
});

export const specialistPasswordLoginSchema = z.object({
  phone: z.string().min(1),
  password: z.string().min(8).max(128),
});
