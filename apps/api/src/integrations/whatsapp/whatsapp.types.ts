export type WhatsappOutboundScenario =
  | "order_accepted"
  | "app_invite"
  | "call_followup"
  | "qc_escalation";

export type WhatsappMessagePreviewRequest = {
  scenario: WhatsappOutboundScenario;
  customerName: string;
  phone: string;
  orderNumber?: string;
  specialistName?: string;
  appLink?: string;
  discountLabel?: string;
};

export type WhatsappSendMessageRequest = {
  phone: string;
  text: string;
};
