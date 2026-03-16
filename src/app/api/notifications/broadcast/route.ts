import { NextRequest, NextResponse } from "next/server";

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
    const message = await response.text();
    throw new Error(message || `Backend request failed with ${response.status}`);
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

export async function POST(request: NextRequest) {
  try {
    const accessToken = await getAccessToken();
    const body = await request.text();
    const response = await fetch(`${getBackendUrl()}/notifications/broadcast`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body,
      cache: "no-store",
    });

    const text = await response.text();
    return new NextResponse(text, {
      status: response.status,
      headers: {
        "Content-Type": response.headers.get("Content-Type") ?? "application/json",
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        message:
          error instanceof Error
            ? error.message
            : "Failed to proxy notification broadcast request.",
      },
      { status: 500 },
    );
  }
}
