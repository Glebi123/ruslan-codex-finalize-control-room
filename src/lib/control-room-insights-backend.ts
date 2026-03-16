import "server-only";

const defaultBackendUrl = "http://127.0.0.1:3020/api/v1";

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

export type AuditLogSummary = {
  id: string;
  actorUserId: string | null;
  actorRole:
    | "system"
    | "client"
    | "specialist"
    | "sales_manager"
    | "admin"
    | "quality_control"
    | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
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

export type QualityControlActionResult = {
  orderId: string;
  status: "new" | "canceled";
  message: string;
  updatedAt: string;
};

export type BackendReachability = {
  reachable: boolean;
};

function getBackendUrl() {
  return process.env.ECO_SERVICE_API_URL?.trim() || defaultBackendUrl;
}

function getAdminBridgeCredentials() {
  return {
    userId: process.env.ECO_SERVICE_ADMIN_USER_ID?.trim() || "admin-user",
    role: (process.env.ECO_SERVICE_ADMIN_ROLE?.trim() || "admin") as "admin" | "sales_manager",
    phone: process.env.ECO_SERVICE_ADMIN_PHONE?.trim() || "+70000000000",
    fullName: process.env.ECO_SERVICE_ADMIN_FULL_NAME?.trim() || "Admin",
  };
}

async function parseJsonResponse<T>(response: Response, path: string): Promise<T> {
  if (response.status === 204) {
    throw new Error(`Backend request returned empty response: ${path}`);
  }
  const text = await response.text();
  if (!text.trim()) {
    throw new Error(`Backend request returned empty response: ${path}`);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Backend request returned invalid JSON: ${path}`);
  }
}

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${getBackendUrl()}${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    throw new Error(`Backend request failed: ${path}`);
  }

  return parseJsonResponse<T>(response, path);
}

async function getAccessToken() {
  const credentials = getAdminBridgeCredentials();
  const session = await fetchJson<{
    accessToken: string;
  }>("/auth/session", {
    method: "POST",
    body: JSON.stringify(credentials),
  });

  return session.accessToken;
}

async function fetchAuthorizedJson<T>(path: string): Promise<T> {
  const accessToken = await getAccessToken();
  return fetchJson<T>(path, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
}

async function mutateAuthorizedJson<T>(path: string, body: unknown): Promise<T> {
  const accessToken = await getAccessToken();
  return fetchJson<T>(path, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(body),
  });
}

export async function getAnalyticsOverview() {
  return fetchAuthorizedJson<AnalyticsOverview>("/analytics/overview");
}

export async function listRecentAuditLogs(limit = 8) {
  return fetchAuthorizedJson<AuditLogSummary[]>(`/audit-logs?limit=${limit}`);
}

export async function listQualityControlOrders() {
  return fetchAuthorizedJson<QualityControlOrderSummary[]>("/management/quality-control/orders");
}

export async function returnQualityControlOrderToQueue(orderId: string, comment?: string) {
  return mutateAuthorizedJson<QualityControlActionResult>(
    `/management/quality-control/orders/${orderId}/return-to-queue`,
    comment ? { comment } : {},
  );
}

export async function cancelQualityControlOrder(orderId: string, reason: string) {
  return mutateAuthorizedJson<QualityControlActionResult>(
    `/management/quality-control/orders/${orderId}/cancel`,
    { reason },
  );
}

export async function reassignQualityControlOrder(
  orderId: string,
  specialistId: string,
  comment?: string,
) {
  return mutateAuthorizedJson<QualityControlActionResult>(
    `/management/quality-control/orders/${orderId}/reassign`,
    comment ? { specialistId, comment } : { specialistId },
  );
}

export async function getBackendReachability(): Promise<BackendReachability> {
  try {
    await fetchJson("/health");
    return { reachable: true };
  } catch {
    return { reachable: false };
  }
}
