import "server-only";

import type { Franchisee, RoutingRule } from "@/lib/lead-routing-types";

const defaultBackendUrl = "http://127.0.0.1:3020/api/v1";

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

export async function listAdminFranchisees() {
  return fetchJson<Franchisee[]>("/admin/franchisees");
}

export async function updateAdminFranchisee(
  franchiseeId: string,
  patch: Partial<Franchisee>,
) {
  return fetchJson<Franchisee>(`/admin/franchisees/${franchiseeId}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export async function listAdminRoutingRules() {
  return fetchJson<RoutingRule[]>("/admin/routing-rules");
}

export async function updateAdminRoutingRule(ruleId: string, patch: Partial<RoutingRule>) {
  return fetchJson<RoutingRule>(`/admin/routing-rules/${ruleId}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}
