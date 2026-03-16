export type SpecialistManagementSummary = {
  specialistId: string;
  userId: string;
  fullName: string;
  phone: string;
  cityId: string | null;
  cityName: string | null;
  description: string | null;
  rating: number;
  isApproved: boolean;
  isOnTestPeriod: boolean;
  testPeriodEndAt: string | null;
  lastSeenAt: string | null;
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

export type ManagementCitySummary = {
  id: string;
  name: string;
  countryCode: string;
  timezone: string;
  isActive: boolean;
};

export type SpecialistApprovalPatch = {
  isApproved?: boolean;
  isOnTestPeriod?: boolean;
  testPeriodEndAt?: string | null;
};

export type SpecialistDocumentCreateRequest = {
  documentType:
    | "contract"
    | "supplementary_agreement"
    | "other";
  storageBucket: string;
  storageKey: string;
};

export type SpecialistDocumentUploadRequest = {
  documentType:
    | "contract"
    | "supplementary_agreement"
    | "other";
  fileName: string;
  contentBase64: string;
  mimeType: string;
};

export type SpecialistDocumentSummary = {
  id: string;
  specialistId: string;
  documentType: string;
  storageBucket: string;
  storageKey: string;
  downloadUrl?: string;
  uploadedByManagerId: string | null;
  createdAt: string;
};

export type SpecialistPaymentCreateRequest = {
  categoryId: string;
  siteLabel?: string;
  amount: number;
  cashboxLabel?: string;
  paidAt: string;
  periodStartAt?: string | null;
  periodEndAt?: string | null;
};

export type SpecialistPaymentSummary = {
  id: string;
  specialistId: string;
  categoryId: string;
  salesManagerId: string | null;
  siteLabel: string | null;
  amount: number;
  cashboxLabel: string | null;
  paidAt: string;
  periodStartAt: string | null;
  periodEndAt: string | null;
  createdAt: string;
};

export type SpecialistWhitelistCreateRequest = {
  phone: string;
  cityId?: string | null;
  note?: string;
  categories: Array<{
    categoryId: string;
    monthlyFeeAmount?: number;
    leadSharePercent?: number;
    callSharePercent?: number;
    isTestPeriod?: boolean;
    testPeriodEndAt?: string | null;
  }>;
};

export type SpecialistWhitelistCategorySummary = {
  id: string;
  categoryId: string;
  categoryName: string;
  monthlyFeeAmount: number;
  leadSharePercent: number;
  callSharePercent: number;
  isTestPeriod: boolean;
  testPeriodEndAt: string | null;
};

export type SpecialistWhitelistSummary = {
  id: string;
  phone: string;
  cityId: string | null;
  cityName: string | null;
  addedByManagerId: string;
  addedByManagerUserId: string | null;
  addedByManagerName: string | null;
  addedByManagerPhone: string | null;
  note: string | null;
  isActive: boolean;
  createdAt: string;
  categories: SpecialistWhitelistCategorySummary[];
};

export type QualityControlOrderSummary = {
  orderId: string;
  orderNumber: string;
  status: "missed" | "refusal" | "canceled";
  title: string;
  description: string;
  categoryId: string;
  sourceChannel: "site_whatsapp" | "direct_call" | "repeat_whatsapp" | "mobile_app";
  createdAt: string;
  updatedAt: string;
  currentSpecialistId: string | null;
  lastAssignmentStatus: string | null;
  lastRefusalReason: string | null;
};

export type QualityControlReturnRequest = {
  comment?: string;
};

export type QualityControlCancelRequest = {
  reason: string;
};

export type QualityControlReassignRequest = {
  specialistId: string;
  comment?: string;
  priority?: number;
};

export type QualityControlActionResult = {
  orderId: string;
  status: "new" | "canceled";
  message: string;
  updatedAt: string;
  assignmentId?: string;
  specialistId?: string;
};
