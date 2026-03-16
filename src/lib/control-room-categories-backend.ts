import "server-only";

const defaultBackendUrl = "http://127.0.0.1:3020/api/v1";

export type CategoryKind = "service" | "product";

export type QualificationCategory = {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  kind: CategoryKind;
  isActive: boolean;
  qualifierConfig: Record<string, unknown>;
};

export type CreateQualificationCategoryRequest = {
  parentId?: string;
  name: string;
  slug: string;
  kind: CategoryKind;
  isActive?: boolean;
  qualifierConfig?: Record<string, unknown>;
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

export async function listQualificationCategories() {
  return fetchJson<QualificationCategory[]>("/categories");
}

export async function getQualificationCategory(categoryId: string) {
  return fetchJson<QualificationCategory>(`/categories/${categoryId}`);
}

export async function createQualificationCategory(
  payload: CreateQualificationCategoryRequest,
) {
  return fetchJson<QualificationCategory>("/categories", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateQualificationCategory(
  categoryId: string,
  patch: Partial<QualificationCategory>,
) {
  return fetchJson<QualificationCategory>(`/categories/${categoryId}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export async function deactivateQualificationCategory(categoryId: string) {
  return fetchJson<QualificationCategory>(`/categories/${categoryId}`, {
    method: "DELETE",
  });
}
