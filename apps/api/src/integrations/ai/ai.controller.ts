import { BadRequestException, Body, Controller, Post } from "@nestjs/common";

import { transcriptSummarySchema } from "./ai.schemas";
import { AiService } from "./ai.service";

@Controller("integrations/ai")
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post("summarize-transcript")
  async summarizeTranscript(@Body() body: unknown) {
    const parsed = transcriptSummarySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "AI_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.aiService.summarizeTranscript(parsed.data);
  }
}
