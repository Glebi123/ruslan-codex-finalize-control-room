import { Inject, Injectable } from "@nestjs/common";

import { AppConfigService } from "../../config/app-config.service";
import type {
  TranscriptSummaryRequest,
  TranscriptSummaryResult,
} from "./ai.types";

@Injectable()
export class AiService {
  constructor(
    @Inject(AppConfigService)
    private readonly appConfigService: AppConfigService,
  ) {}

  async summarizeTranscript(
    input: TranscriptSummaryRequest,
  ): Promise<TranscriptSummaryResult> {
    if (input.useOpenAi) {
      return this.summarizeWithOpenAi(input);
    }

    return this.summarizeFallback(input);
  }

  private async summarizeWithOpenAi(
    input: TranscriptSummaryRequest,
  ): Promise<TranscriptSummaryResult> {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.appConfigService.openAiApiKey}`,
      },
      body: JSON.stringify({
        model: this.appConfigService.openAiModel,
        input: [
          {
            role: "system",
            content: [
              {
                type: "input_text",
                text: "Extract address, task, notes and short summary from the transcript. Return JSON with keys summary, extractedAddress, extractedTask, extractedNotes.",
              },
            ],
          },
          {
            role: "user",
            content: [
              {
                type: "input_text",
                text: input.transcript,
              },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      return this.summarizeFallback(input);
    }

    const payload = (await response.json()) as {
      output_text?: string;
    };

    try {
      const parsed = JSON.parse(payload.output_text ?? "{}") as {
        summary?: string;
        extractedAddress?: string;
        extractedTask?: string;
        extractedNotes?: string;
      };

      return {
        transcript: input.transcript,
        summary: parsed.summary ?? "Summary is unavailable",
        extractedAddress: parsed.extractedAddress ?? "Address not found",
        extractedTask: parsed.extractedTask ?? "Task not found",
        extractedNotes: parsed.extractedNotes ?? "Notes not found",
        provider: "openai",
        model: this.appConfigService.openAiModel,
      };
    } catch {
      return this.summarizeFallback(input);
    }
  }

  private summarizeFallback(input: TranscriptSummaryRequest): TranscriptSummaryResult {
    const firstSentence =
      input.transcript.split(/[.!?]/).map((part) => part.trim()).find(Boolean) ??
      input.transcript;

    return {
      transcript: input.transcript,
      summary: firstSentence,
      extractedAddress: this.extractByKeyword(input.transcript, ["адрес", "ул", "улица"]) ?? "Address not found",
      extractedTask: this.extractByKeyword(input.transcript, ["нужно", "проблема", "задача"]) ?? "Task not found",
      extractedNotes: `Source channel: ${input.sourceChannel}`,
      provider: "internal_summary",
      model: this.appConfigService.openAiModel,
    };
  }

  private extractByKeyword(text: string, keywords: string[]) {
    const normalized = text.toLowerCase();
    const foundKeyword = keywords.find((keyword) => normalized.includes(keyword));
    if (!foundKeyword) {
      return null;
    }

    const index = normalized.indexOf(foundKeyword);
    return text.slice(index, Math.min(text.length, index + 140)).trim();
  }
}
