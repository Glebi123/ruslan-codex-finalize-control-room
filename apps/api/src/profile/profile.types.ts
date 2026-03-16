export type ClientSelfProfile = {
  userId: string;
  fullName: string;
  phone: string;
  email: string | null;
  cityName: string | null;
  defaultAddress: string | null;
  bonusBalance: number;
  activeOrdersCount: number;
  archivedOrdersCount: number;
};

export type SpecialistSelfProfile = {
  specialistId: string;
  userId: string;
  fullName: string;
  phone: string;
  cityName: string | null;
  description: string | null;
  rating: number;
  isApproved: boolean;
  isOnTestPeriod: boolean;
  testPeriodEndAt: string | null;
  bonusBalance: number;
  categories: Array<{
    specialistCategoryId: string;
    categoryId: string;
    categoryName: string;
    monthlyFeeAmount: number;
    leadSharePercent: number;
    callSharePercent: number;
    isActive: boolean;
    lastPaidAt: string | null;
    paymentPeriodEndAt: string | null;
  }>;
  metrics: {
    leadsLast30Days: number;
    completedRevenueLast30Days: number;
  };
  paymentWarning: {
    show: boolean;
    message: string | null;
    nextPaymentDate: string | null;
    overdueDays: number | null;
  };
  documents: Array<{
    id: string;
    documentType:
      | "completion_act"
      | "warranty_card"
      | "contract"
      | "supplementary_agreement"
      | "other";
    storageBucket: string;
    storageKey: string;
    downloadUrl?: string;
    createdAt: string;
  }>;
};

export type SalesManagerSelfProfile = {
  salesManagerId: string;
  userId: string;
  fullName: string;
  phone: string;
  cityName: string | null;
  categoriesCount: number;
  specialistsCount: number;
};

export type UpdateClientProfileRequest = {
  fullName?: string;
  email?: string | null;
  cityId?: string | null;
  defaultAddress?: string | null;
};

export type RequestClientPhoneChangeRequest = {
  newPhone: string;
};

export type ConfirmClientPhoneChangeRequest = {
  newPhone: string;
  code: string;
};
