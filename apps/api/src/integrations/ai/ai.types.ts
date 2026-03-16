export type TranscriptSummaryRequest = {
  transcript: string;
  sourceChannel: "direct_call" | "site_whatsapp" | "repeat_whatsapp" | "mobile_app";
  useOpenAi?: boolean;
};

export type TranscriptSummaryResult = {
  transcript: string;
  summary: string;
  extractedAddress: string;
  extractedTask: string;
  extractedNotes: string;
  provider: "openai" | "internal_summary";
  model: string;
};
