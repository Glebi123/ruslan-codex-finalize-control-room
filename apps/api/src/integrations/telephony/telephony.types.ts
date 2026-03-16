export type TelephonyEscalationRequest = {
  orderId: string;
  missedAttempts: number;
  currentSpecialistId?: string;
};

export type MaskedCallPreviewRequest = {
  orderId: string;
  specialistId: string;
  clientId: string;
  specialistPhoneMasked: string;
};

export type CreateOrderFromCallRequest = {
  clientPhone: string;
  clientName?: string;
  categoryId: string;
  cityId: string;
  transcript: string;
  specialistId?: string;
  provider?: string;
  providerCallId?: string;
  maskedNumber?: string;
  recordingUrl?: string;
  startedAt?: string;
  endedAt?: string;
  durationSeconds?: number;
  useOpenAi?: boolean;
};

export type CompletedCallWebhookPayload = {
  provider?: string;
  providerCallId?: string;
  clientPhone: string;
  clientName?: string;
  categoryId: string;
  cityId: string;
  transcript: string;
  specialistId?: string;
  maskedNumber?: string;
  recordingUrl?: string;
  startedAt?: string;
  endedAt?: string;
  durationSeconds?: number;
  useOpenAi?: boolean;
};

export type CreateOrderFromCallResult = {
  orderId: string;
  orderNumber: string;
  clientId: string;
  callId: string;
  transcriptSummary: {
    summary: string;
    extractedAddress: string;
    extractedTask: string;
    extractedNotes: string;
    provider: "openai" | "internal_summary";
    model: string;
  };
  followUp: {
    deliveryChannel: "whatsapp" | "sms_placeholder";
    delivered: boolean;
    revealClientPhoneToSpecialist: boolean;
    clientPhoneVisibleToSpecialist: string | null;
  };
};

export type CompletedCallWebhookResult = {
  received: true;
  provider: string;
  providerCallId: string | null;
  orderId: string;
  orderNumber: string;
  callId: string;
  deliveryChannel: "whatsapp" | "sms_placeholder";
  delivered: boolean;
  revealClientPhoneToSpecialist: boolean;
  clientPhoneVisibleToSpecialist: string | null;
};
