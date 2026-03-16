import { z } from "zod";

export const transcriptSummarySchema = z.object({
  transcript: z.string().min(1),
  sourceChannel: z.enum([
    "direct_call",
    "site_whatsapp",
    "repeat_whatsapp",
    "mobile_app",
  ]),
  useOpenAi: z.boolean().optional(),
});
