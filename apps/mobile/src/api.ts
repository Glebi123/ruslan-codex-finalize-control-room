import type { AppRole, CompletionDraftItem } from "./types";

const defaultApiBaseUrl = "http://127.0.0.1:3020/api/v1";

function getApiBaseUrl() {
  const envValue =
    process.env.EXPO_PUBLIC_ECO_SERVICE_API_URL ??
    process.env.NEXT_PUBLIC_ECO_SERVICE_API_URL;

  return envValue?.trim() || defaultApiBaseUrl;
}

async function postJson<TResponse>(path: string, body: unknown) {
  return postJsonWithToken<TResponse>(path, body);
}

async function getJsonWithToken<TResponse>(path: string, token?: string) {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  if (!response.ok) {
    throw new Error(`Request failed: ${path}`);
  }

  return (await response.json()) as TResponse;
}

function toQueryString(query: Record<string, string | undefined>) {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(query)) {
    if (value) {
      params.set(key, value);
    }
  }

  const encoded = params.toString();
  return encoded ? `?${encoded}` : "";
}

async function postJsonWithToken<TResponse>(path: string, body: unknown, token?: string) {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw await createApiError(response, path);
  }

  return (await response.json()) as TResponse;
}

async function patchJsonWithToken<TResponse>(path: string, body: unknown, token?: string) {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw await createApiError(response, path);
  }

  return (await response.json()) as TResponse;
}

async function createApiError(response: Response, path: string) {
  try {
    const payload = (await response.json()) as {
      message?: string | { code?: string; message?: string } | string[];
      error?: string;
      code?: string;
      phone?: string;
    };

    const messageFromPayload =
      typeof payload.message === "string"
        ? payload.message.trim()
        : Array.isArray(payload.message)
          ? payload.message.find((item) => item.trim())?.trim()
          : payload.message && typeof payload.message === "object"
            ? payload.message.code === "SPECIALIST_WHITELIST_REQUIRED"
              ? `Номер ${payload.phone ?? ""} не зарегистрирован как специалист. Используйте номер специалиста из whitelist или обратитесь к менеджеру продаж.`
              : payload.message.message?.trim() || payload.message.code?.trim()
            : "";

    const message =
      messageFromPayload ||
      payload.error?.trim() ||
      payload.code?.trim() ||
      `Request failed: ${path}`;

    return new Error(message);
  } catch {
    return new Error(`Request failed: ${path}`);
  }
}

export async function createSession(role: AppRole, phone: string) {
  const fallbackUserByRole: Record<AppRole, string> = {
    client: "0335305e-5bb8-4e46-9a37-2cc1a1f0a952",
    specialist: "33333333-3333-3333-3333-333333333331",
    sales_manager: "33333333-3333-3333-3333-333333333332",
  };

  const configuredUserId =
    role === "client"
      ? process.env.EXPO_PUBLIC_ECO_SERVICE_CLIENT_USER_ID ??
        process.env.NEXT_PUBLIC_ECO_SERVICE_CLIENT_USER_ID
      : role === "specialist"
        ? process.env.EXPO_PUBLIC_ECO_SERVICE_SPECIALIST_USER_ID ??
          process.env.NEXT_PUBLIC_ECO_SERVICE_SPECIALIST_USER_ID
        : process.env.EXPO_PUBLIC_ECO_SERVICE_SALES_MANAGER_USER_ID ??
          process.env.NEXT_PUBLIC_ECO_SERVICE_SALES_MANAGER_USER_ID;

  return postJson<{
    accessToken: string;
    refreshToken: string;
    user: {
      sub: string;
      role: string;
      phone: string;
      fullName: string;
      type: "access";
    };
  }>("/auth/session", {
    userId: configuredUserId?.trim() || fallbackUserByRole[role],
    role,
    phone,
    fullName:
      role === "client"
        ? "Client"
        : role === "specialist"
          ? "Specialist"
          : "Sales Manager",
  });
}

export async function requestWhatsappOtp(
  role: AppRole,
  phone: string,
  fullName?: string,
) {
  return postJson<{
    deliveryChannel: "whatsapp" | "development";
    phone: string;
    expiresAt: string;
    testCode?: string;
  }>("/auth/whatsapp/request-code", {
    role,
    phone,
    fullName,
  });
}

export async function verifyWhatsappOtp(
  role: AppRole,
  phone: string,
  code: string,
  fullName?: string,
) {
  return postJson<{
    accessToken: string;
    refreshToken: string;
    user: {
      sub: string;
      role: string;
      phone: string;
      fullName: string;
      type: "access";
    };
  }>("/auth/whatsapp/verify-code", {
    role,
    phone,
    code,
    fullName,
  });
}

export async function getClientProfile(token?: string) {
  return getJsonWithToken<{
    userId: string;
    fullName: string;
    phone: string;
    email: string | null;
    cityName: string | null;
    defaultAddress: string | null;
    bonusBalance: number;
    activeOrdersCount: number;
    archivedOrdersCount: number;
  }>("/profile/client/me", token);
}

export async function getSpecialistProfile(token?: string) {
  return getJsonWithToken<{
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
    paymentWarning: {
      show: boolean;
      message: string | null;
      nextPaymentDate: string | null;
      overdueDays: number | null;
    };
    documents: Array<{
      id: string;
      documentType: "completion_act" | "warranty_card" | "contract" | "supplementary_agreement" | "other";
      storageBucket: string;
      storageKey: string;
      downloadUrl?: string;
      createdAt: string;
    }>;
    metrics: {
      leadsLast30Days: number;
      completedRevenueLast30Days: number;
    };
  }>("/profile/specialist/me", token);
}

export async function getSalesManagerProfile(token?: string) {
  return getJsonWithToken<{
    salesManagerId: string;
    userId: string;
    fullName: string;
    phone: string;
    cityName: string | null;
    categoriesCount: number;
    specialistsCount: number;
  }>("/profile/sales-manager/me", token);
}

export async function createOrderIntakePreview(input: {
  clientId: string;
  categoryId: string;
  title: string;
  description: string;
  cityId: string;
  street: string;
  fullAddress: string;
  preferredVisitAt: string;
}) {
  return postJson<{
    status: "new";
    hiddenContactPolicy: "masked_until_accept";
    visibleAddress: {
      street: string;
      fullAddress: string | null;
    };
  }>("/orders/intake-preview", {
    ...input,
    channel: "mobile_app",
  });
}

export async function createOrder(
  input: {
    clientId: string;
    categoryId: string;
    title: string;
    description: string;
    cityId: string;
    street: string;
    fullAddress: string;
    preferredVisitAt: string;
  },
  token?: string,
) {
  return postJsonWithToken<{
    id: string;
    orderNumber: string;
    clientId: string;
    clientName: string | null;
    categoryId: string;
    sourceChannel: "mobile_app";
    status: string;
    title: string;
    description: string;
    streetVisibleToSpecialist: string | null;
    fullAddress: string | null;
    preferredVisitAt: string | null;
    createdAt: string;
    updatedAt: string;
    currentSpecialistId: string | null;
    bonusReward: number;
  }>("/orders", {
    ...input,
    channel: "mobile_app",
  }, token);
}

export async function updateOrder(
  orderId: string,
  input: {
    title?: string;
    description?: string;
    street?: string;
    fullAddress?: string;
    preferredVisitAt?: string | null;
  },
  token?: string,
) {
  return patchJsonWithToken<{
    id: string;
    orderNumber: string;
    clientId: string;
    clientName: string | null;
    categoryId: string;
    sourceChannel: "site_whatsapp" | "direct_call" | "repeat_whatsapp" | "mobile_app";
    status: string;
    title: string;
    description: string;
    streetVisibleToSpecialist: string | null;
    fullAddress: string | null;
    preferredVisitAt: string | null;
    createdAt: string;
    updatedAt: string;
    currentSpecialistId: string | null;
    bonusReward: number;
  }>(`/orders/${orderId}`, input, token);
}

export async function cancelOrder(
  orderId: string,
  input: {
    reason?: string;
  } = {},
  token?: string,
) {
  return postJsonWithToken<{
    id: string;
    orderNumber: string;
    clientId: string;
    clientName: string | null;
    categoryId: string;
    sourceChannel: "site_whatsapp" | "direct_call" | "repeat_whatsapp" | "mobile_app";
    status: string;
    title: string;
    description: string;
    streetVisibleToSpecialist: string | null;
    fullAddress: string | null;
    preferredVisitAt: string | null;
    createdAt: string;
    updatedAt: string;
    currentSpecialistId: string | null;
    bonusReward: number;
  }>(`/orders/${orderId}/cancel`, input, token);
}

export async function listOrders(
  query: {
    clientId?: string;
    specialistId?: string;
    categoryId?: string;
    status?: string;
    sourceChannel?: "site_whatsapp" | "direct_call" | "repeat_whatsapp" | "mobile_app";
  },
  token?: string,
) {
  return getJsonWithToken<
    Array<{
      id: string;
      orderNumber: string;
      clientId: string;
      clientName: string | null;
      categoryId: string;
      cityId: string | null;
      sourceChannel: "site_whatsapp" | "direct_call" | "repeat_whatsapp" | "mobile_app";
      status: string;
      title: string;
      description: string;
      streetVisibleToSpecialist: string | null;
      fullAddress: string | null;
      preferredVisitAt: string | null;
      createdAt: string;
      updatedAt: string;
      currentSpecialistId: string | null;
      bonusReward: number;
    }>
  >(`/orders${toQueryString(query)}`, token);
}

export async function listOrderAssignments(orderId: string, token?: string) {
  return getJsonWithToken<
    Array<{
      id: string;
      orderId: string;
      specialistId: string;
      assignmentType: "lead" | "call" | "reassignment" | "refusal_return";
      status: "new" | "accepted" | "rejected" | "missed" | "in_progress" | "completed" | "refusal";
      priority: number;
      assignedAt: string;
      respondByAt: string | null;
      acceptedAt: string | null;
      rejectedAt: string | null;
      missedAt: string | null;
      refusalReason: string | null;
      refusalComment: string | null;
    }>
  >(`/orders/${orderId}/assignments`, token);
}

export async function listOrderMessages(orderId: string, token?: string) {
  return getJsonWithToken<
    Array<{
      id: string;
      orderId: string;
      authorUserId: string | null;
      authorRole: "system" | "client" | "specialist" | "sales_manager" | "admin" | "quality_control";
      messageType: "text" | "system" | "image" | "video" | "file";
      body: string;
      createdAt: string;
    }>
  >(`/orders/${orderId}/messages`, token);
}

export async function createOrderMessage(
  orderId: string,
  input: {
    authorUserId?: string;
    authorRole: "system" | "client" | "specialist" | "sales_manager" | "admin" | "quality_control";
    messageType?: "text" | "system" | "image" | "video" | "file";
    body: string;
  },
  token?: string,
) {
  return postJsonWithToken<{
    id: string;
    orderId: string;
    authorUserId: string | null;
    authorRole: "system" | "client" | "specialist" | "sales_manager" | "admin" | "quality_control";
    messageType: "text" | "system" | "image" | "video" | "file";
    body: string;
    createdAt: string;
  }>(`/orders/${orderId}/messages`, input, token);
}

export async function listOrderCalls(orderId: string, token?: string) {
  return getJsonWithToken<
    Array<{
      id: string;
      orderId: string | null;
      specialistId: string | null;
      clientId: string | null;
      provider: string;
      providerCallId: string | null;
      direction: "incoming" | "outgoing" | "missed";
      status: "ringing" | "answered" | "missed" | "completed" | "failed";
      maskedNumber: string | null;
      recordingUrl: string | null;
      startedAt: string | null;
      endedAt: string | null;
      durationSeconds: number | null;
      transcript: string | null;
      summary: string | null;
      extractedAddress: string | null;
      extractedTask: string | null;
      extractedNotes: string | null;
    }>
  >(`/orders/${orderId}/calls`, token);
}

export async function getOrderReview(orderId: string, token?: string) {
  return getJsonWithToken<{
    id: string;
    orderId: string;
    clientId: string;
    specialistId: string;
    rating: number;
    comment: string | null;
    createdAt: string;
  } | null>(`/orders/${orderId}/review`, token);
}

export async function createOrderReview(
  orderId: string,
  input: {
    clientId: string;
    rating: number;
    comment?: string;
  },
  token?: string,
) {
  return postJsonWithToken<{
    id: string;
    orderId: string;
    clientId: string;
    specialistId: string;
    rating: number;
    comment: string | null;
    createdAt: string;
  }>(`/orders/${orderId}/review`, input, token);
}

export async function listOrderAttachments(orderId: string, token?: string) {
  return getJsonWithToken<
    Array<{
      id: string;
      orderId: string | null;
      messageId: string | null;
      uploadedByUserId: string | null;
      fileType: "image" | "video" | "pdf" | "audio" | "other";
      storageBucket: string;
      storageKey: string;
      originalName: string;
      mimeType: string;
      createdAt: string;
    }>
  >(`/orders/${orderId}/attachments`, token);
}

export async function getOrderAttachmentDownload(
  orderId: string,
  attachmentId: string,
  token?: string,
) {
  return getJsonWithToken<{
    id: string;
    orderId: string | null;
    messageId: string | null;
    uploadedByUserId: string | null;
    fileType: "image" | "video" | "pdf" | "audio" | "other";
    storageBucket: string;
    storageKey: string;
    originalName: string;
    mimeType: string;
    createdAt: string;
    downloadUrl: string;
  }>(`/orders/${orderId}/attachments/${attachmentId}/download`, token);
}

export async function createOrderAssignment(
  orderId: string,
  input: {
    specialistId: string;
    assignmentType: "lead" | "call" | "reassignment" | "refusal_return";
    priority?: number;
    respondByAt?: string;
  },
  token?: string,
) {
  return postJsonWithToken<{
    id: string;
    orderId: string;
    specialistId: string;
    assignmentType: string;
    status: string;
  }>(`/orders/${orderId}/assignments`, input, token);
}

export async function acceptOrderAssignment(orderId: string, assignmentId: string, token?: string) {
  return postJsonWithToken(`/orders/${orderId}/assignments/${assignmentId}/accept`, {}, token);
}

export async function rejectOrderAssignment(
  orderId: string,
  assignmentId: string,
  input: {
    nextSpecialistId?: string;
    priority?: number;
  } = {},
  token?: string,
) {
  return postJsonWithToken(
    `/orders/${orderId}/assignments/${assignmentId}/reject`,
    input,
    token,
  );
}

export async function startOrderAssignment(orderId: string, assignmentId: string, token?: string) {
  return postJsonWithToken(`/orders/${orderId}/assignments/${assignmentId}/start`, {}, token);
}

export async function refuseOrderAssignment(
  orderId: string,
  assignmentId: string,
  input: {
    reason: string;
    comment?: string;
    nextSpecialistId?: string;
    priority?: number;
  },
  token?: string,
) {
  return postJsonWithToken(
    `/orders/${orderId}/assignments/${assignmentId}/refusal`,
    input,
    token,
  );
}

export async function completeOrderAssignment(
  orderId: string,
  assignmentId: string,
  input: {
    items: CompletionDraftItem[];
  },
  token?: string,
) {
  return postJsonWithToken<{
    order: {
      id: string;
      status: string;
    };
    assignment: {
      id: string;
      status: string;
    };
    documents: Array<{
      id: string;
      type: "completion_act" | "warranty_card";
      storageBucket: string;
      storageKey: string;
    }>;
  }>(
    `/orders/${orderId}/assignments/${assignmentId}/complete`,
    {
      items: input.items.map((item) => ({
        title: item.title,
        priceAmount: Number(item.price),
        warrantyDays: parseInt(item.warranty, 10) || 0,
      })),
    },
    token,
  );
}

export async function listOrderDocuments(orderId: string, token?: string) {
  return getJsonWithToken<
    Array<{
      id: string;
      orderId: string;
      documentType: "completion_act" | "warranty_card" | "contract" | "supplementary_agreement" | "other";
      storageBucket: string;
      storageKey: string;
      createdByUserId: string | null;
      createdAt: string;
    }>
  >(`/orders/${orderId}/documents`, token);
}

export async function getOrderDocumentDownload(
  orderId: string,
  documentId: string,
  token?: string,
) {
  return getJsonWithToken<{
    id: string;
    orderId: string;
    documentType: string;
    storageBucket: string;
    storageKey: string;
    downloadUrl: string;
  }>(`/orders/${orderId}/documents/${documentId}/download`, token);
}

export async function listManagedSpecialists(token?: string) {
  return getJsonWithToken<
    Array<{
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
    }>
  >("/management/specialists", token);
}

export async function updateManagedSpecialistApproval(
  specialistId: string,
  input: {
    isApproved?: boolean;
    isOnTestPeriod?: boolean;
    testPeriodEndAt?: string | null;
  },
  token?: string,
) {
  return patchJsonWithToken<{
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
  }>(`/management/specialists/${specialistId}/approval`, input, token);
}

export async function listSpecialistDocuments(specialistId: string, token?: string) {
  return getJsonWithToken<
    Array<{
      id: string;
      specialistId: string;
      documentType: string;
      storageBucket: string;
      storageKey: string;
      uploadedByManagerId: string | null;
      createdAt: string;
    }>
  >(`/management/specialists/${specialistId}/documents`, token);
}

export async function getSpecialistDocumentDownload(
  specialistId: string,
  documentId: string,
  token?: string,
) {
  return getJsonWithToken<{
    id: string;
    downloadUrl: string;
    storageBucket: string;
    storageKey: string;
  }>(`/management/specialists/${specialistId}/documents/${documentId}/download`, token);
}

export async function generateOrderDocuments(input: {
  orderNumber: string;
  clientName: string;
  specialistName: string;
  address: string;
  completedAt: string;
  items: CompletionDraftItem[];
}) {
  return postJson<{
    orderNumber: string;
    totalAmount: number;
    completionAct: {
      type: "completion_act";
      html: string;
    };
    warrantyCard: {
      type: "warranty_card";
      html: string;
    };
  }>("/documents/generate-order-documents", {
    ...input,
    items: input.items.map((item) => ({
      title: item.title,
      priceAmount: Number(item.price),
      warrantyDays: parseInt(item.warranty, 10) || 0,
    })),
  });
}
