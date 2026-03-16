export type AnalyticsRangeQuery = {
  dateFrom?: string;
  dateTo?: string;
  cityId?: string;
  categoryId?: string;
  specialistId?: string;
  interval?: "day" | "week";
};

export type AnalyticsOverview = {
  filters: {
    dateFrom: string | null;
    dateTo: string | null;
    cityId: string | null;
    categoryId: string | null;
    specialistId: string | null;
    interval: "day" | "week";
  };
  clients: {
    total: number;
    newInRange: number;
    repeatInRange: number;
    averageCheck: number;
    bonusAccrualAmount: number;
  };
  specialists: {
    total: number;
    approved: number;
    activeInRange: number;
    averageRating: number;
    averageResponseMinutes: number;
  };
  orders: {
    totalInRange: number;
    completed: number;
    canceled: number;
    missed: number;
    refusal: number;
    revenueAmount: number;
  };
  channels: Array<{
    sourceChannel: "site_whatsapp" | "direct_call" | "repeat_whatsapp" | "mobile_app";
    ordersCount: number;
  }>;
  statuses: Array<{
    status: "new" | "in_progress" | "awaiting_confirmation" | "completed" | "canceled" | "missed" | "refusal";
    ordersCount: number;
  }>;
  categories: Array<{
    categoryId: string;
    categoryName: string;
    ordersCount: number;
    completedOrders: number;
    revenueAmount: number;
  }>;
  specialistsPerformance: Array<{
    specialistId: string;
    fullName: string;
    assignedCount: number;
    acceptedCount: number;
    completedCount: number;
    missedCount: number;
    refusalCount: number;
    rating: number;
    revenueAmount: number;
  }>;
  timeseries: Array<{
    bucket: string;
    ordersCount: number;
    completedCount: number;
    revenueAmount: number;
  }>;
};
