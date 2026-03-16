export type OrderIntakeRequest = {
  clientId: string;
  categoryId: string;
  channel: "site_whatsapp" | "direct_call" | "repeat_whatsapp" | "mobile_app";
  title: string;
  description: string;
  cityId: string;
  street: string;
  fullAddress?: string;
  preferredVisitAt?: string;
  latitude?: number;
  longitude?: number;
};

export type OrderIntakePreview = {
  status: "new";
  hiddenContactPolicy: "masked_until_accept";
  visibleAddress: {
    street: string;
    fullAddress: string | null;
  };
};

export type CreateOrderRequest = OrderIntakeRequest & {
  priceType?: string;
  priceFrom?: number;
  priceTo?: number;
  fixedPrice?: number;
  consultationPrice?: number;
  firstOrderDiscountApplied?: boolean;
  bonusReward?: number;
};

export type OrderStatus =
  | "new"
  | "in_progress"
  | "awaiting_confirmation"
  | "completed"
  | "canceled"
  | "missed"
  | "refusal"
  | "escalated_to_qc";

export type OrderSummary = {
  id: string;
  orderNumber: string;
  clientId: string;
  clientName: string | null;
  categoryId: string;
  cityId: string | null;
  sourceChannel: OrderIntakeRequest["channel"];
  status: OrderStatus;
  title: string;
  description: string;
  streetVisibleToSpecialist: string | null;
  fullAddress: string | null;
  preferredVisitAt: string | null;
  createdAt: string;
  updatedAt: string;
  currentSpecialistId: string | null;
  bonusReward: number;
};

export type OrderListQuery = {
  clientId?: string;
  specialistId?: string;
  categoryId?: string;
  status?: OrderStatus;
  sourceChannel?: OrderIntakeRequest["channel"];
};

export type UpdateOrderRequest = {
  title?: string;
  description?: string;
  street?: string;
  fullAddress?: string;
  preferredVisitAt?: string | null;
  priceType?: string | null;
  priceFrom?: number | null;
  priceTo?: number | null;
  fixedPrice?: number | null;
  consultationPrice?: number | null;
  bonusReward?: number | null;
};

export type CancelOrderRequest = {
  reason?: string;
};

export type AssignmentType =
  | "lead"
  | "call"
  | "broadcast"
  | "reassignment"
  | "refusal_return";

export type AssignmentStatus =
  | "new"
  | "accepted"
  | "rejected"
  | "missed"
  | "cancelled"
  | "in_progress"
  | "completed"
  | "refusal";

export type CreateAssignmentRequest = {
  specialistId?: string;
  salesManagerId?: string;
  assignmentType: AssignmentType;
  priority?: number;
  respondByAt?: string;
};

export type ReassignAssignmentRequest = {
  nextSpecialistId?: string;
  priority?: number;
};

export type RefusalAssignmentRequest = {
  reason: string;
  comment?: string;
  nextSpecialistId?: string;
  priority?: number;
};

export type CompleteAssignmentItem = {
  title: string;
  priceAmount: number;
  warrantyDays: number;
};

export type CompleteAssignmentRequest = {
  items: CompleteAssignmentItem[];
};

export type OrderAssignmentSummary = {
  id: string;
  orderId: string;
  specialistId: string | null;
  salesManagerId: string | null;
  assignmentType: AssignmentType;
  status: AssignmentStatus;
  priority: number;
  assignedAt: string;
  respondByAt: string | null;
  acceptedAt: string | null;
  rejectedAt: string | null;
  missedAt: string | null;
  refusalReason: string | null;
  refusalComment: string | null;
};

export type CompleteAssignmentResult = {
  order: OrderSummary;
  assignment: OrderAssignmentSummary;
  documents: Array<{
    id: string;
    type: "completion_act" | "warranty_card";
    storageBucket: string;
    storageKey: string;
  }>;
};

export type OrderDocumentSummary = {
  id: string;
  orderId: string;
  documentType: "completion_act" | "warranty_card" | "contract" | "supplementary_agreement" | "other";
  storageBucket: string;
  storageKey: string;
  createdByUserId: string | null;
  createdAt: string;
};

export type OrderMessageSummary = {
  id: string;
  orderId: string;
  authorUserId: string | null;
  authorRole: "system" | "client" | "specialist" | "sales_manager" | "admin" | "quality_control";
  messageType: "text" | "system" | "image" | "video" | "file";
  body: string;
  createdAt: string;
};

export type CreateOrderMessageRequest = {
  authorUserId?: string;
  authorRole: OrderMessageSummary["authorRole"];
  messageType?: OrderMessageSummary["messageType"];
  body: string;
};

export type OrderChatSession = {
  userId: string;
  role: OrderMessageSummary["authorRole"];
  orderIds: string[];
  phone?: string;
  fullName?: string;
};

export type OrderCallSummary = {
  id: string;
  orderId: string | null;
  specialistId: string | null;
  clientId: string | null;
  provider: string;
  providerCallId: string | null;
  direction: "incoming" | "outgoing" | "missed";
  status: "ringing" | "answered" | "missed" | "completed" | "failed";
  maskedNumber: string | null;
  recordingUrl: string | null;
  startedAt: string | null;
  endedAt: string | null;
  durationSeconds: number | null;
  transcript: string | null;
  summary: string | null;
  extractedAddress: string | null;
  extractedTask: string | null;
  extractedNotes: string | null;
};

export type OrderReviewSummary = {
  id: string;
  orderId: string;
  clientId: string;
  specialistId: string;
  rating: number;
  comment: string | null;
  createdAt: string;
};

export type CreateOrderReviewRequest = {
  clientId: string;
  rating: number;
  comment?: string;
};

export type OrderAttachmentSummary = {
  id: string;
  orderId: string | null;
  messageId: string | null;
  uploadedByUserId: string | null;
  fileType: "image" | "video" | "pdf" | "audio" | "other";
  storageBucket: string;
  storageKey: string;
  originalName: string;
  mimeType: string;
  createdAt: string;
};

export type CreateOrderAttachmentRequest = {
  messageId?: string;
  uploadedByUserId?: string;
  fileType: OrderAttachmentSummary["fileType"];
  originalName: string;
  mimeType: string;
  contentBase64: string;
};
