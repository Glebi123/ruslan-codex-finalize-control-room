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

export type SpecialistWhitelistCategorySummary = {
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
  note: string | null;
  isActive: boolean;
  createdAt: string;
  managerUserId: string;
  managerName: string | null;
  categories: SpecialistWhitelistCategorySummary[];
};

export type ManagementCitySummary = {
  id: string;
  name: string;
  countryCode: string;
  timezone: string;
  isActive: boolean;
};

export type SpecialistWhitelistCreatePayload = {
  phone: string;
  cityId?: string | null;
  note?: string | null;
  categories: Array<{
    categoryId: string;
    monthlyFeeAmount?: number | null;
    leadSharePercent?: number | null;
    callSharePercent?: number | null;
    isTestPeriod?: boolean;
    testPeriodEndAt?: string | null;
  }>;
};

export async function listSpecialistWhitelist() {
  return fetchAuthorizedJson<SpecialistWhitelistSummary[]>("/management/specialist-whitelist");
}

export async function listManagementCities() {
  return fetchAuthorizedJson<ManagementCitySummary[]>("/management/cities");
}

export async function createSpecialistWhitelistEntry(
  payload: SpecialistWhitelistCreatePayload,
) {
  return fetchAuthorizedJson<SpecialistWhitelistSummary>("/management/specialist-whitelist", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function deactivateSpecialistWhitelistEntry(entryId: string) {
  return fetchAuthorizedJson<SpecialistWhitelistSummary>(
    `/management/specialist-whitelist/${entryId}/deactivate`,
    {
      method: "PATCH",
    },
  );
}
