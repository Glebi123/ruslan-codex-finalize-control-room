import "server-only";

const defaultBackendUrl = "http://localhost:3020/api/v1";

function getBackendUrl() {
  return process.env.ECO_SERVICE_BACKEND_URL ?? defaultBackendUrl;
}

function getAdminBridgeCredentials() {
  return {
    userId: process.env.ECO_SERVICE_ADMIN_USER_ID ?? "00000000-0000-0000-0000-000000000001",
    role: (process.env.ECO_SERVICE_ADMIN_ROLE ?? "admin") as "admin" | "sales_manager",
    phone: process.env.ECO_SERVICE_ADMIN_PHONE ?? "+77070000010",
    fullName: process.env.ECO_SERVICE_ADMIN_NAME ?? "Control Room Admin",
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
    headers: {
      Accept: "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Backend request failed with ${response.status}`);
  }

  return parseJsonResponse<T>(response, path);
}

async function getAccessToken() {
  const credentials = getAdminBridgeCredentials();
  const session = await fetchJson<{ accessToken: string }>("/auth/session", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(credentials),
  });

  return session.accessToken;
}

async function fetchAuthorizedJson<T>(path: string, init?: RequestInit) {
  const accessToken = await getAccessToken();
  return fetchJson<T>(path, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers ?? {}),
    },
  });
}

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

export type SpecialistApprovalPatch = {
  isApproved?: boolean;
  isOnTestPeriod?: boolean;
  testPeriodEndAt?: string | null;
};

export type SpecialistPaymentCreatePayload = {
  categoryId: string;
  siteLabel?: string | null;
  amount: number;
  cashboxLabel?: string | null;
  paidAt: string;
  periodStartAt?: string | null;
  periodEndAt?: string | null;
};

export async function listManagedSpecialists() {
  return fetchAuthorizedJson<SpecialistManagementSummary[]>("/management/specialists");
}

export async function updateManagedSpecialistApproval(
  specialistId: string,
  payload: SpecialistApprovalPatch,
) {
  return fetchAuthorizedJson<SpecialistManagementSummary>(
    `/management/specialists/${specialistId}/approval`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    },
  );
}

export async function createManagedSpecialistPayment(
  specialistId: string,
  payload: SpecialistPaymentCreatePayload,
) {
  return fetchAuthorizedJson(`/management/specialists/${specialistId}/payments`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}
