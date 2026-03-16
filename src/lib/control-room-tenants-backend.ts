import "server-only";

const defaultBackendUrl = "http://127.0.0.1:3020/api/v1";

export type TenantSummary = {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  email: string | null;
  cityId: string | null;
  description: string | null;
  rating: number;
  isApproved: boolean;
  isOnTestPeriod: boolean;
  testPeriodEndAt: string | null;
  lastSeenAt: string | null;
  isActive: boolean;
};

export type CreateTenantRequest = {
  fullName: string;
  phone: string;
  email?: string;
  cityId?: string;
  description?: string;
  isApproved?: boolean;
  isOnTestPeriod?: boolean;
  testPeriodEndAt?: string;
};

export type UpdateTenantRequest = Partial<CreateTenantRequest> & {
  isActive?: boolean;
};

function getBackendUrl() {
  return process.env.ECO_SERVICE_API_URL?.trim() || defaultBackendUrl;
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

export async function listTenants() {
  return fetchJson<TenantSummary[]>("/tenants");
}

export async function getTenant(tenantId: string) {
  return fetchJson<TenantSummary>(`/tenants/${tenantId}`);
}

export async function createTenant(payload: CreateTenantRequest) {
  return fetchJson<TenantSummary>("/tenants", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateTenant(
  tenantId: string,
  patch: UpdateTenantRequest,
) {
  return fetchJson<TenantSummary>(`/tenants/${tenantId}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export async function deactivateTenant(tenantId: string) {
  return fetchJson<TenantSummary>(`/tenants/${tenantId}`, {
    method: "DELETE",
  });
}
