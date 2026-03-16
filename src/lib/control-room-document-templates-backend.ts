import "server-only";

const defaultBackendUrl = "http://127.0.0.1:3020/api/v1";

export type DocumentTemplateSummary = {
  id: string;
  templateName: string;
  documentType: string;
  bodyHtml: string;
  variables: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type DocumentTemplateMutation = {
  templateName?: string;
  documentType?: string;
  bodyHtml?: string;
  variables?: string[];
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

export async function listDocumentTemplates() {
  return fetchJson<DocumentTemplateSummary[]>("/documents/templates");
}

export async function createDocumentTemplate(
  body: Required<DocumentTemplateMutation>,
) {
  return fetchJson<DocumentTemplateSummary>("/documents/templates", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function updateDocumentTemplate(
  templateId: string,
  patch: DocumentTemplateMutation,
) {
  return fetchJson<DocumentTemplateSummary>(`/documents/templates/${templateId}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export async function deactivateDocumentTemplate(templateId: string) {
  return fetchJson<DocumentTemplateSummary>(`/documents/templates/${templateId}`, {
    method: "DELETE",
  });
}
