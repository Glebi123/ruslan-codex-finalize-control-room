export type AppRole = "client" | "specialist" | "sales_manager" | "admin";

export type ClientTab = "create" | "orders" | "chat" | "profile";

export type SpecialistTab = "intake" | "orders" | "calls" | "profile";

export type OrderStatus =
  | "Новый"
  | "В работе"
  | "На проверке"
  | "Ожидает подтверждения"
  | "Завершён"
  | "Отменён"
  | "Пропущено"
  | "Отказ";

export type OrderSource =
  | "Сайт -> WhatsApp"
  | "Прямой звонок"
  | "Повторный WhatsApp"
  | "Приложение";

export type AttachmentKind = "Фото" | "Видео" | "PDF";

export type Attachment = {
  id: string;
  label: string;
  kind: AttachmentKind;
};

export type ChatRole = "system" | "client" | "specialist" | "sales_manager" | "admin";

export type ChatMessage = {
  id: string;
  author: string;
  role: ChatRole;
  text?: string;
  time: string;
  audioUrl?: string;
  audioDurationSeconds?: number;
  audioTranscription?: string;
};

export type CallDirection = string;

export type CallLog = {
  id: string;
  direction: CallDirection;
  time: string;
  duration: string;
  note: string;
};

export type OrderDocument = {
  id: string;
  title: string;
  status: string;
  updatedAt: string;
  downloadUrl?: string;
};

export type CompletionDraftItem = {
  id: string;
  title: string;
  price: string;
  warranty: string;
};

export type SpecialistPreview = {
  name: string;
  rating: string;
  experience: string;
  city: string;
  photos: string[];
};

export type ClientOrder = {
  id: string;
  backendOrderId?: string;
  orderNumber?: string;
  title: string;
  category: string;
  status: OrderStatus;
  source: OrderSource;
  description: string;
  addressStreet: string;
  fullAddress: string;
  preferredWindow: string;
  priceLabel: string;
  bonusReward: string;
  attachments: Attachment[];
  specialist: SpecialistPreview | null;
  assignedSpecialistName?: string | null;
  messages: ChatMessage[];
  calls: CallLog[];
  documents: OrderDocument[];
  rating: number;
  review: string;
  showAppOffer: boolean;
  updatedAtLabel?: string;
  assignedSpecialistStatus?: "online" | "offline" | null;
};

export type SpecialistLead = {
  id: string;
  backendAssignmentId?: string;
  backendOrderId?: string;
  backendClientId?: string;
  linkedOrderId: string;
  title: string;
  category: string;
  status: OrderStatus;
  source: OrderSource;
  customerName: string;
  maskedPhone: string;
  street: string;
  fullAddress: string;
  specialistDistanceKm?: number | null;
  preferredWindow: string;
  priceLabel: string;
  brief: string;
  attachments: Attachment[];
  transcript: string;
  summary: string;
  nextAction: string;
  timerLabel: string;
  callHistory: CallLog[];
  completionDraft: CompletionDraftItem[];
  accepted: boolean;
  started: boolean;
  refusalReason: string;
  assignedSpecialistStatus?: "online" | "offline" | null;
};

export type ClientProfile = {
  fullName: string;
  phone: string;
  email: string;
  birthDate: string;
  city: string;
  address: string;
  bonuses: string;
  primaryBenefit: string;
};

export type SpecialistMetric = {
  label: string;
  value: string;
};

export type SpecialistProfile = {
  fullName: string;
  phone: string;
  city: string;
  description?: string;
  status: "online" | "offline";
  lastActiveAt?: string;
  lastLocationAt?: string;
  ratingValue: string;
  ratingVotesLabel: string;
  ratingHistory: Array<{
    id: string;
    score: number;
    comment: string;
    createdAt: string;
    orderId: string;
  }>;
  categories: string[];
  paymentBanner: string;
  showPaymentWarning: boolean;
  nextPaymentDate?: string;
  overdueDays?: number | null;
  contractNote: string;
  perCategoryFee: string[];
  metrics: SpecialistMetric[];
  bonuses: string;
  documents: OrderDocument[];
  salesManager: {
    name: string;
    city: string;
    phone: string;
    testWindow: string;
  };
};

export type SalesManagerSpecialist = {
  specialistId: string;
  userId: string;
  fullName: string;
  phone: string;
  cityName: string | null;
  isApproved: boolean;
  isOnTestPeriod: boolean;
  testPeriodEndAt: string | null;
  categories: Array<{
    specialistCategoryId: string;
    categoryId: string;
    categoryName: string;
    categorySlug: string;
    monthlyFeeAmount: number;
    leadSharePercent: number;
    callSharePercent: number;
    isActive: boolean;
    approvedAt: string | null;
  }>;
};

export type SalesManagerProfile = {
  salesManagerId: string;
  userId: string;
  fullName: string;
  phone: string;
  cityName: string | null;
  categoriesCount: number;
  specialistsCount: number;
};

export type CategoryPreset = {
  id: string;
  label: string;
  estimate: string;
  preferredWindow: string;
  defaultAddress: string;
  leadTitle: string;
  prompt: string;
};

export type CreateOrderDraft = {
  query: string;
  categoryId: string;
  description: string;
  address: string;
  preferredWindow: string;
};
