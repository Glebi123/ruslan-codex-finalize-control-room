import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useMemo, useState } from "react";
import {
  Linking,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  acceptOrderAssignment,
  cancelOrder,
  completeOrderAssignment,
  createOrder,
  createOrderAssignment,
  createOrderMessage,
  createOrderReview,
  getClientProfile,
  getSalesManagerProfile,
  getSpecialistProfile,
  listOrderAssignments,
  listOrderMessages,
  listOrders,
  listManagedSpecialists,
  refuseOrderAssignment,
  rejectOrderAssignment,
  requestWhatsappOtp,
  startOrderAssignment,
  updateManagedSpecialistApproval,
  verifyWhatsappOtp,
} from "./api";
import {
  categoryPresets,
  clientProfile as initialClientProfile,
  initialClientOrders,
  initialSpecialistLeads,
  specialistProfile as initialSpecialistProfile,
} from "./local-data";
import { colors, radius, shadow } from "./theme";
import type {
  AppRole,
  CategoryPreset,
  ChatMessage,
  ClientOrder,
  ClientProfile,
  ClientTab,
  SalesManagerProfile,
  SalesManagerSpecialist,
  SalesManagerTab,
  SpecialistLead,
  SpecialistProfile,
  SpecialistTab,
} from "./types";

type NoticeTone = "info" | "success" | "danger";

type NoticeState = {
  tone: NoticeTone;
  text: string;
};

type PersistedSession = {
  role: AppRole;
  accessToken: string;
  refreshToken: string;
  userId: string;
};

const SESSION_STORAGE_KEY = "eco_service_mobile_session_v1";

const defaultSalesManagerProfile = {
  salesManagerId: "local-sales-manager",
  userId: "local-sales-manager-user",
  fullName: "Руслан Нуртаев",
  phone: "+7 701 100 00 10",
  city: "Алматы",
  specialists: 12,
  categories: 8,
};

const clientTabs: Array<{ id: ClientTab; label: string }> = [
  { id: "create", label: "Создать" },
  { id: "orders", label: "Заказы" },
  { id: "chat", label: "Чат" },
  { id: "profile", label: "Профиль" },
];

const LOCAL_TEST_CITY_ID = "11111111-1111-1111-1111-111111111111";
const LOCAL_TEST_SPECIALIST_ID = "44444444-4444-4444-4444-444444444441";
const CONFIGURED_CITY_ID =
  process.env.EXPO_PUBLIC_ECO_SERVICE_CITY_ID?.trim() ||
  process.env.NEXT_PUBLIC_ECO_SERVICE_CITY_ID?.trim() ||
  LOCAL_TEST_CITY_ID;
const CONFIGURED_SPECIALIST_ID =
  process.env.EXPO_PUBLIC_ECO_SERVICE_SPECIALIST_ID?.trim() ||
  process.env.NEXT_PUBLIC_ECO_SERVICE_SPECIALIST_ID?.trim() ||
  LOCAL_TEST_SPECIALIST_ID;
const backendCategoryByPreset: Record<string, string> = {
  cleaning:
    process.env.EXPO_PUBLIC_ECO_SERVICE_CATEGORY_CLEANING_ID?.trim() ||
    process.env.NEXT_PUBLIC_ECO_SERVICE_CATEGORY_CLEANING_ID?.trim() ||
    "22222222-2222-2222-2222-222222222221",
  electric:
    process.env.EXPO_PUBLIC_ECO_SERVICE_CATEGORY_ELECTRIC_ID?.trim() ||
    process.env.NEXT_PUBLIC_ECO_SERVICE_CATEGORY_ELECTRIC_ID?.trim() ||
    "22222222-2222-2222-2222-222222222222",
  plumbing:
    process.env.EXPO_PUBLIC_ECO_SERVICE_CATEGORY_PLUMBING_ID?.trim() ||
    process.env.NEXT_PUBLIC_ECO_SERVICE_CATEGORY_PLUMBING_ID?.trim() ||
    "22222222-2222-2222-2222-222222222222",
  appliance:
    process.env.EXPO_PUBLIC_ECO_SERVICE_CATEGORY_APPLIANCE_ID?.trim() ||
    process.env.NEXT_PUBLIC_ECO_SERVICE_CATEGORY_APPLIANCE_ID?.trim() ||
    "22222222-2222-2222-2222-222222222222",
};

const specialistTabs: Array<{ id: SpecialistTab; label: string }> = [
  { id: "intake", label: "Заявки" },
  { id: "orders", label: "Работа" },
  { id: "calls", label: "Звонки" },
  { id: "profile", label: "Профиль" },
];

const salesManagerTabs: Array<{ id: SalesManagerTab; label: string }> = [
  { id: "overview", label: "Обзор" },
  { id: "specialists", label: "Специалисты" },
  { id: "workspace", label: "Пайплайн" },
];

const completedOrderStatus = "Завершён" as ClientOrder["status"];
const canceledOrderStatus = "Отменён" as ClientOrder["status"];

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function setNotice(
  setter: (value: NoticeState) => void,
  tone: NoticeTone,
  text: string,
) {
  setter({ tone, text });
}

function getCreatePreset(categoryId: string) {
  return (
    categoryPresets.find((item) => item.id === categoryId) ??
    categoryPresets[0]
  );
}

function getPresetByBackendCategoryId(categoryId: string) {
  const presetId = Object.keys(backendCategoryByPreset).find(
    (id) => backendCategoryByPreset[id] === categoryId,
  );
  if (!presetId) {
    return null;
  }
  return categoryPresets.find((item) => item.id === presetId) ?? null;
}

function formatKzPhoneInput(value: string) {
  const digits = value.replace(/\D/g, "");
  const normalized = digits.startsWith("7")
    ? digits.slice(0, 11)
    : `7${digits}`.slice(0, 11);
  const rest = normalized.slice(1);
  const parts = [
    rest.slice(0, 3),
    rest.slice(3, 6),
    rest.slice(6, 8),
    rest.slice(8, 10),
  ].filter(Boolean);

  return parts.length > 0 ? `+7 ${parts.join(" ")}` : "+7 ";
}

function formatBirthDateInput(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (!digits) {
    return "";
  }

  if (digits.length <= 2) {
    return digits;
  }

  if (digits.length <= 4) {
    return `${digits.slice(0, 2)}.${digits.slice(2)}`;
  }

  return `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4)}`;
}

function formatBackendDateLabel(value?: string | null) {
  if (!value) {
    return null;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return parsed.toLocaleDateString("ru-RU");
}

function getNameInitials(fullName: string) {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);

  if (parts.length === 0) {
    return "К";
  }

  return parts.map((part) => part[0]?.toUpperCase() ?? "").join("");
}

function normalizeProfileField(value?: string | null) {
  const normalized = value?.trim() ?? "";
  if (!normalized) {
    return "";
  }

  const lowered = normalized.toLowerCase();
  if (
    lowered === "не указан" ||
    lowered === "не указана" ||
    lowered === "адрес не указан"
  ) {
    return "";
  }

  return normalized;
}

function displayProfileField(value?: string | null, fallback = "Не заполнено") {
  const normalized = normalizeProfileField(value);
  return normalized || fallback;
}

function getDocumentTitle(documentType: string) {
  switch (documentType) {
    case "contract":
      return "\u0414\u043e\u0433\u043e\u0432\u043e\u0440";
    case "supplementary_agreement":
      return "\u0414\u043e\u043f. \u0441\u043e\u0433\u043b\u0430\u0448\u0435\u043d\u0438\u0435";
    case "completion_act":
      return "\u0410\u043a\u0442 \u0432\u044b\u043f\u043e\u043b\u043d\u0435\u043d\u043d\u044b\u0445 \u0440\u0430\u0431\u043e\u0442";
    case "warranty_card":
      return "\u0413\u0430\u0440\u0430\u043d\u0442\u0438\u0439\u043d\u044b\u0439 \u0442\u0430\u043b\u043e\u043d";
    default:
      return "\u0414\u043e\u043a\u0443\u043c\u0435\u043d\u0442";
  }
}

function mapAssignmentStatusToLeadStatus(status?: string): SpecialistLead["status"] {
  switch (status) {
    case "in_progress":
      return "В работе" as SpecialistLead["status"];
    case "completed":
      return "Завершён" as SpecialistLead["status"];
    case "refusal":
      return "Отказ" as SpecialistLead["status"];
    case "missed":
    case "rejected":
      return "Пропущено" as SpecialistLead["status"];
    default:
      return "Новый" as SpecialistLead["status"];
  }
}

function getAssignmentStatusHint(status?: string) {
  switch (status) {
    case "accepted":
      return "Согласуйте детали и начните выполнение.";
    case "in_progress":
      return "Работа в процессе. После завершения сформируйте документы.";
    case "completed":
      return "Заявка уже завершена.";
    case "refusal":
      return "Отказ принят системой.";
    case "missed":
    case "rejected":
      return "Заявка возвращена в очередь.";
    default:
      return "Ожидает принятия специалистом.";
  }
}

type BackendOrderSummary = Awaited<ReturnType<typeof listOrders>>[number];
type BackendOrderMessage = Awaited<ReturnType<typeof listOrderMessages>>[number];

function mapBackendOrderStatusToClientStatus(status?: string): ClientOrder["status"] {
  switch (status) {
    case "in_progress":
      return "В работе" as ClientOrder["status"];
    case "completed":
      return completedOrderStatus;
    case "canceled":
    case "cancelled":
    case "missed":
    case "refusal":
    case "escalated_to_qc":
      return canceledOrderStatus;
    case "awaiting_confirmation":
      return "Ожидает подтверждения" as ClientOrder["status"];
    default:
      return "Новый" as ClientOrder["status"];
  }
}

function mapBackendOrderSourceToClientSource(
  sourceChannel: BackendOrderSummary["sourceChannel"],
): ClientOrder["source"] {
  switch (sourceChannel) {
    case "site_whatsapp":
      return "Сайт -> WhatsApp" as ClientOrder["source"];
    case "direct_call":
      return "Прямой звонок" as ClientOrder["source"];
    case "repeat_whatsapp":
      return "Повторный WhatsApp" as ClientOrder["source"];
    default:
      return "Приложение" as ClientOrder["source"];
  }
}

function formatBackendMessageTime(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return "Сейчас";
  }

  return parsed.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function mapBackendMessageToClientChatMessage(message: BackendOrderMessage): ChatMessage {
  const role: ChatMessage["role"] =
    message.authorRole === "client"
      ? "client"
      : message.authorRole === "specialist"
        ? "specialist"
        : "system";

  const author =
    role === "client"
      ? "Вы"
      : role === "specialist"
        ? "Исполнитель"
        : "ECO-SERVICE";

  return {
    id: message.id,
    author,
    role,
    text: message.body,
    time: formatBackendMessageTime(message.createdAt),
  };
}

function mapBackendOrderToClientOrder(
  order: BackendOrderSummary,
  backendMessages: BackendOrderMessage[] = [],
): ClientOrder {
  const preset = getPresetByBackendCategoryId(order.categoryId);
  const status = mapBackendOrderStatusToClientStatus(order.status);
  const updatedAtLabel = formatBackendDateLabel(order.updatedAt) ?? "Сейчас";
  const systemMessageText =
    status === completedOrderStatus
      ? "Заказ завершен. Документы доступны в профиле."
      : status === canceledOrderStatus
        ? "Заказ закрыт."
        : "Заявка создана и находится в работе.";
  const mappedMessages = backendMessages
    .map(mapBackendMessageToClientChatMessage)
    .filter((item) => item.text.trim().length > 0);

  return {
    id: order.id,
    backendOrderId: order.id,
    title: order.title,
    category: preset?.label ?? order.categoryId,
    status,
    source: mapBackendOrderSourceToClientSource(order.sourceChannel),
    description: order.description,
    addressStreet:
      order.streetVisibleToSpecialist ??
      order.fullAddress?.split(",")[0]?.trim() ??
      "Адрес не указан",
    fullAddress: order.fullAddress ?? order.streetVisibleToSpecialist ?? "Адрес не указан",
    preferredWindow: formatBackendDateLabel(order.preferredVisitAt) ?? "По согласованию",
    priceLabel: preset?.estimate ?? "По согласованию",
    bonusReward: `+${order.bonusReward} бонусов после завершения`,
    attachments: [],
    specialist: null,
    messages:
      mappedMessages.length > 0
        ? mappedMessages
        : [
            {
              id: `msg-${order.id}`,
              author: "ECO-SERVICE",
              role: "system",
              text: systemMessageText,
              time: updatedAtLabel,
            },
          ],
    calls: [],
    documents: [],
    rating: 0,
    review: "",
    showAppOffer: false,
  };
}

function getHumanReadableError(error: unknown, fallback: string) {
  if (error instanceof Error) {
    if (/failed to fetch|network request failed|fetch failed|load failed/i.test(error.message)) {
      return "Нет соединения с API. Проверьте, что backend запущен и разрешён CORS для текущего адреса.";
    }
    if (error.message.includes("ASSIGNMENT_INVALID_STATUS")) {
      return "Статус заявки уже изменился. Список действий обновлён.";
    }
    return error.message;
  }
  return fallback;
}

function isAssignmentInvalidStatusError(error: unknown) {
  return error instanceof Error && error.message.includes("ASSIGNMENT_INVALID_STATUS");
}

export function EcoserviceApp() {
  const insets = useSafeAreaInsets();
  const [authRole, setAuthRole] = useState<AppRole>("client");
  const [authenticatedRole, setAuthenticatedRole] = useState<AppRole | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authRefreshToken, setAuthRefreshToken] = useState<string | null>(null);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [isSessionRestoring, setIsSessionRestoring] = useState(true);
  const [phone, setPhone] = useState("+7 ");
  const [fullName, setFullName] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [authStep, setAuthStep] = useState<"request" | "verify">("request");
  const [otpPending, setOtpPending] = useState(false);
  const [notice, setNoticeState] = useState<NoticeState>({
    tone: "info",
    text: "Коды входа, заявки и уведомления идут в WhatsApp.",
  });

  const [clientTab, setClientTab] = useState<ClientTab>("create");
  const [specialistTab, setSpecialistTab] = useState<SpecialistTab>("intake");
  const [salesManagerTab, setSalesManagerTab] = useState<SalesManagerTab>("overview");

  const [clientProfile, setClientProfile] = useState<ClientProfile>(deepClone(initialClientProfile));
  const [specialistProfile, setSpecialistProfile] = useState<SpecialistProfile>(
    deepClone(initialSpecialistProfile),
  );
  const [salesManagerProfile, setSalesManagerProfile] = useState<SalesManagerProfile>({
    salesManagerId: defaultSalesManagerProfile.salesManagerId,
    userId: defaultSalesManagerProfile.userId,
    fullName: defaultSalesManagerProfile.fullName,
    phone: defaultSalesManagerProfile.phone,
    cityName: defaultSalesManagerProfile.city,
    categoriesCount: defaultSalesManagerProfile.categories,
    specialistsCount: defaultSalesManagerProfile.specialists,
  });
  const [clientOrders, setClientOrders] =
    useState<ClientOrder[]>(deepClone(initialClientOrders));
  const [specialistLeads, setSpecialistLeads] =
    useState<SpecialistLead[]>(deepClone(initialSpecialistLeads));
  const [managedSpecialists, setManagedSpecialists] = useState<SalesManagerSpecialist[]>([]);
  const [salesManagerBusyId, setSalesManagerBusyId] = useState<string | null>(null);

  const [draftCategoryId, setDraftCategoryId] = useState(categoryPresets[0]?.id ?? "");
  const [draftQuery, setDraftQuery] = useState(categoryPresets[0]?.label ?? "");
  const [draftDescription, setDraftDescription] = useState(
    categoryPresets[0]?.prompt ?? "",
  );
  const [draftAddress, setDraftAddress] = useState(
    categoryPresets[0]?.defaultAddress ?? initialClientProfile.address,
  );
  const [draftPreferredWindow, setDraftPreferredWindow] = useState(
    categoryPresets[0]?.preferredWindow ?? "",
  );
  const [specialistRefusalInput, setSpecialistRefusalInput] = useState("");
  const [clientOrdersView, setClientOrdersView] = useState<"active" | "archive">("active");
  const [selectedClientOrderId, setSelectedClientOrderId] = useState<string | null>(null);
  const [clientReviewDraft, setClientReviewDraft] = useState("");
  const [clientReviewRating, setClientReviewRating] = useState(0);
  const [chatDraft, setChatDraft] = useState("");
  const [specialistChatOrderId, setSpecialistChatOrderId] = useState<string | null>(null);
  const [specialistChatDraft, setSpecialistChatDraft] = useState("");
  const [specialistChatsByOrderId, setSpecialistChatsByOrderId] = useState<
    Record<string, ChatMessage[]>
  >({});
  const [selectedSpecialistOrderId, setSelectedSpecialistOrderId] = useState<string | null>(null);
  const [isClientProfileEditOpen, setIsClientProfileEditOpen] = useState(false);
  const [isSpecialistProfileEditOpen, setIsSpecialistProfileEditOpen] = useState(false);

  const selectedOrder = clientOrders.find((order) => order.id === selectedClientOrderId) ?? null;
  const activeClientOrders = clientOrders.filter(
    (order) => order.status !== completedOrderStatus && order.status !== canceledOrderStatus,
  );
  const archivedClientOrders = clientOrders.filter(
    (order) => order.status === completedOrderStatus || order.status === canceledOrderStatus,
  );
  const ordersForCurrentView =
    clientOrdersView === "active" ? activeClientOrders : archivedClientOrders;
  const selectedOrderInCurrentView =
    ordersForCurrentView.find((order) => order.id === selectedClientOrderId) ??
    ordersForCurrentView[0] ??
    null;
  const selectedChatOrder =
    activeClientOrders.find((order) => order.id === selectedClientOrderId) ??
    activeClientOrders[0] ??
    null;
  const activeLead =
    specialistLeads.find((lead) => lead.accepted && !lead.started) ??
    specialistLeads.find((lead) => lead.started) ??
    specialistLeads.find((lead) => lead.status === ("Новый" as SpecialistLead["status"])) ??
    specialistLeads[0] ??
    null;
  const canStartActiveLead = Boolean(activeLead?.accepted && !activeLead.started);
  const canCompleteActiveLead = Boolean(activeLead?.started);
  const canRefuseActiveLead = Boolean(activeLead?.accepted || activeLead?.started);
  const canCallActiveLead = Boolean(activeLead?.accepted || activeLead?.started);
  const specialistChatLeads = specialistLeads.filter((lead) => lead.accepted || lead.started);
  const selectedSpecialistChatLead =
    specialistChatLeads.find((lead) => lead.linkedOrderId === specialistChatOrderId) ??
    specialistChatLeads[0] ??
    null;
  const selectedSpecialistChatMessages =
    (selectedSpecialistChatLead
      ? specialistChatsByOrderId[selectedSpecialistChatLead.linkedOrderId]
      : null) ?? [];

  const salesSummary = useMemo(
    () => ({
      specialists:
        salesManagerProfile.specialistsCount ||
        managedSpecialists.length ||
        defaultSalesManagerProfile.specialists,
      categories:
        salesManagerProfile.categoriesCount || defaultSalesManagerProfile.categories,
    }),
    [
      managedSpecialists.length,
      salesManagerProfile.categoriesCount,
      salesManagerProfile.specialistsCount,
    ],
  );

  async function loadSpecialistLeadsFromBackend(token: string, specialistId: string) {
    const orders = await listOrders({ specialistId }, token);
    const leads: SpecialistLead[] = [];

    for (const order of orders) {
      const assignments = await listOrderAssignments(order.id, token);
      const assignment =
        assignments.find((item) => item.specialistId === specialistId) ?? assignments[0] ?? null;
      const assignmentStatus = assignment?.status ?? "new";

      if (!["new", "accepted", "in_progress"].includes(assignmentStatus)) {
        continue;
      }

      leads.push({
        id: assignment?.id ?? `lead-${order.id}`,
        backendAssignmentId: assignment?.id,
        backendOrderId: order.id,
        linkedOrderId: order.id,
        title: order.title,
        category: order.categoryId,
        status: mapAssignmentStatusToLeadStatus(assignmentStatus),
        source: "Приложение" as SpecialistLead["source"],
        customerName: order.clientName ?? "Клиент",
        maskedPhone: "+7 *** *** ** **",
        street: order.streetVisibleToSpecialist ?? "",
        fullAddress: order.fullAddress ?? "",
        preferredWindow: order.preferredVisitAt ?? "",
        priceLabel: "",
        brief: order.description,
        attachments: [],
        transcript: "",
        summary: order.description,
        nextAction: getAssignmentStatusHint(assignmentStatus),
        timerLabel: "15 минут",
        callHistory: [],
        completionDraft: [
          {
            id: `draft-${order.id}`,
            title: order.title,
            price: "0",
            warranty: "30",
          },
        ],
        accepted: assignment?.status === "accepted" || assignment?.status === "in_progress",
        started: assignment?.status === "in_progress",
        refusalReason: assignment?.refusalReason ?? "",
      });
    }

    setSpecialistLeads(leads);
    const chatsByOrderId: Record<string, ChatMessage[]> = {};
    await Promise.all(
      leads.map(async (lead) => {
        if (!lead.backendOrderId) {
          chatsByOrderId[lead.linkedOrderId] = [];
          return;
        }

        try {
          const messages = await listOrderMessages(lead.backendOrderId, token);
          chatsByOrderId[lead.linkedOrderId] = messages
            .map(mapBackendMessageToClientChatMessage)
            .filter((item) => item.text.trim().length > 0);
        } catch {
          chatsByOrderId[lead.linkedOrderId] = [];
        }
      }),
    );
    setSpecialistChatsByOrderId(chatsByOrderId);
    setSpecialistChatOrderId((current) => {
      if (
        current &&
        leads.some(
          (lead) =>
            lead.linkedOrderId === current && (lead.accepted || lead.started),
        )
      ) {
        return current;
      }

      const firstChatLead = leads.find((lead) => lead.accepted || lead.started);
      return firstChatLead?.linkedOrderId ?? null;
    });
  }

  async function loadClientOrdersFromBackend(token: string, clientId: string) {
    const orders = await listOrders({ clientId }, token);
    const sorted = [...orders].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    const messagesByOrderId = new Map<string, BackendOrderMessage[]>();
    await Promise.all(
      sorted.map(async (order) => {
        try {
          const messages = await listOrderMessages(order.id, token);
          messagesByOrderId.set(order.id, messages);
        } catch {
          messagesByOrderId.set(order.id, []);
        }
      }),
    );
    const mapped = sorted.map((order) =>
      mapBackendOrderToClientOrder(order, messagesByOrderId.get(order.id) ?? []),
    );

    setClientOrders(mapped);
    setSelectedClientOrderId((current) => {
      if (current && mapped.some((order) => order.id === current)) {
        return current;
      }
      return mapped[0]?.id ?? null;
    });

    if (mapped.length === 0) {
      setClientOrdersView("active");
    }
  }

  async function loadSalesManagerState(token: string) {
    const profile = await getSalesManagerProfile(token);
    let specialists: Awaited<ReturnType<typeof listManagedSpecialists>> = [];
    try {
      specialists = await listManagedSpecialists(token);
    } catch {
      specialists = [];
    }

    setSalesManagerProfile({
      salesManagerId: profile.salesManagerId,
      userId: profile.userId,
      fullName: normalizeProfileField(profile.fullName),
      phone: normalizeProfileField(profile.phone),
      cityName: normalizeProfileField(profile.cityName),
      categoriesCount: profile.categoriesCount,
      specialistsCount: profile.specialistsCount,
    });

    setManagedSpecialists(
      specialists.map((specialist) => ({
        specialistId: specialist.specialistId,
        userId: specialist.userId,
        fullName: normalizeProfileField(specialist.fullName),
        phone: normalizeProfileField(specialist.phone),
        cityName: normalizeProfileField(specialist.cityName),
        isApproved: specialist.isApproved,
        isOnTestPeriod: specialist.isOnTestPeriod,
        testPeriodEndAt: specialist.testPeriodEndAt,
        categories: specialist.categories,
      })),
    );
  }

  async function handleToggleSpecialistApproval(specialist: SalesManagerSpecialist) {
    if (!authToken) {
      setNotice(setNoticeState, "danger", "Сессия истекла. Войдите снова.");
      return;
    }

    setSalesManagerBusyId(specialist.specialistId);
    try {
      await updateManagedSpecialistApproval(
        specialist.specialistId,
        { isApproved: !specialist.isApproved },
        authToken,
      );
      await loadSalesManagerState(authToken);
      setNotice(
        setNoticeState,
        "success",
        !specialist.isApproved
          ? "Специалист подтвержден и допущен к заявкам."
          : "Подтверждение специалиста снято.",
      );
    } catch (error) {
      setNotice(
        setNoticeState,
        "danger",
        getHumanReadableError(error, "Не удалось изменить статус специалиста."),
      );
    } finally {
      setSalesManagerBusyId(null);
    }
  }

  async function openControlRoomWorkspace(path: string) {
    try {
      await Linking.openURL(`http://localhost:3000${path}`);
    } catch {
      setNotice(
        setNoticeState,
        "danger",
        "Не удалось открыть Control Room. Проверьте, что http://localhost:3000 запущен.",
      );
    }
  }

  async function hydrateRoleState(role: AppRole, token: string) {
    if (role === "specialist") {
      const profile = await getSpecialistProfile(token);
      setSpecialistProfile({
        fullName: normalizeProfileField(profile.fullName),
        phone: normalizeProfileField(profile.phone),
        city: normalizeProfileField(profile.cityName),
        description: profile.description ?? "Описание опыта пока не заполнено.",
        categories: profile.categories.map((item) => item.categoryName),
        paymentBanner:
          profile.paymentWarning.message ??
          (profile.isApproved
            ? "\u0421\u0442\u0430\u0442\u0443\u0441: \u0430\u043a\u0442\u0438\u0432\u0435\u043d"
            : "\u0421\u0442\u0430\u0442\u0443\u0441: \u043e\u0436\u0438\u0434\u0430\u0435\u0442 \u0443\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043d\u0438\u044f"),
        showPaymentWarning: profile.paymentWarning.show,
        nextPaymentDate: profile.paymentWarning.nextPaymentDate ?? undefined,
        overdueDays: profile.paymentWarning.overdueDays,
        contractNote: profile.isOnTestPeriod
          ? `Тестовый период до ${profile.testPeriodEndAt ?? "дата не указана"}`
          : "Тестовый период завершен или не используется.",
        perCategoryFee: profile.categories.map(
          (item) =>
            `${item.categoryName}: ${item.monthlyFeeAmount} \u0442\u0433/\u043c\u0435\u0441${
              formatBackendDateLabel(item.paymentPeriodEndAt)
                ? ` \u00b7 \u043e\u043f\u043b\u0430\u0442\u0430 \u0434\u043e ${formatBackendDateLabel(
                    item.paymentPeriodEndAt,
                  )}`
                : ""
            }`,
        ),
        metrics: [
          {
            label: "Лиды за 30 дней",
            value: String(profile.metrics.leadsLast30Days),
          },
          {
            label: "Сумма заказов за 30 дней",
            value: `${profile.metrics.completedRevenueLast30Days} тг`,
          },
        ],
        bonuses: `${profile.bonusBalance} бонусов`,
        documents: profile.documents.map((item) => ({
          id: item.id,
          title: getDocumentTitle(item.documentType),
          status: "PDF",
          updatedAt: formatBackendDateLabel(item.createdAt) ?? item.createdAt,
          downloadUrl: item.downloadUrl,
        })),
        salesManager: {
          name: "Менеджер продаж",
          city: normalizeProfileField(profile.cityName),
          phone: "",
          testWindow: profile.testPeriodEndAt ?? "",
        },
      });
      await loadSpecialistLeadsFromBackend(token, profile.specialistId);
      return;
    }

    if (role === "client") {
      const profile = await getClientProfile(token);
      setClientProfile({
        fullName: normalizeProfileField(profile.fullName),
        phone: normalizeProfileField(profile.phone),
        email: normalizeProfileField(profile.email),
        birthDate: "",
        city: normalizeProfileField(profile.cityName),
        address: normalizeProfileField(profile.defaultAddress),
        bonuses: `${profile.bonusBalance} бонусов`,
        primaryBenefit: `Активных заказов: ${profile.activeOrdersCount}, в архиве: ${profile.archivedOrdersCount}`,
      });
      await loadClientOrdersFromBackend(token, profile.userId);
      return;
    }

    if (role === "sales_manager") {
      await loadSalesManagerState(token);
    }
  }

  async function saveSessionToStorage(session: PersistedSession) {
    await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  }

  async function clearSessionFromStorage() {
    await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
  }

  async function applyAuthenticatedSession(
    role: AppRole,
    accessToken: string,
    refreshToken: string,
    userId: string,
  ) {
    setAuthRole(role);
    setAuthToken(accessToken);
    setAuthRefreshToken(refreshToken);
    setAuthUserId(userId);
    await hydrateRoleState(role, accessToken);
    setAuthenticatedRole(role);
    setAuthStep("request");
    setOtpCode("");
  }

  useEffect(() => {
    let isCancelled = false;

    async function restoreSession() {
      try {
        const rawSession = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
        if (!rawSession) {
          return;
        }

        const parsed = JSON.parse(rawSession) as Partial<PersistedSession>;
        if (
          !parsed.role ||
          !parsed.accessToken ||
          !parsed.refreshToken ||
          !parsed.userId
        ) {
          await clearSessionFromStorage();
          return;
        }

        await applyAuthenticatedSession(
          parsed.role,
          parsed.accessToken,
          parsed.refreshToken,
          parsed.userId,
        );
        if (!isCancelled) {
          setNotice(setNoticeState, "info", "Сессия восстановлена.");
        }
      } catch {
        await clearSessionFromStorage();
        if (!isCancelled) {
          setAuthenticatedRole(null);
          setAuthToken(null);
          setAuthRefreshToken(null);
          setAuthUserId(null);
          setNotice(setNoticeState, "info", "Сессия недоступна. Войдите снова.");
        }
      } finally {
        if (!isCancelled) {
          setIsSessionRestoring(false);
        }
      }
    }

    void restoreSession();

    return () => {
      isCancelled = true;
    };
  }, []);

  useEffect(() => {
    if (authenticatedRole !== "specialist") {
      return;
    }

    setSpecialistChatOrderId((current) => {
      if (
        current &&
        specialistChatLeads.some((lead) => lead.linkedOrderId === current)
      ) {
        return current;
      }

      return specialistChatLeads[0]?.linkedOrderId ?? null;
    });
  }, [authenticatedRole, specialistChatLeads]);

  useEffect(() => {
    if (
      authenticatedRole !== "client" ||
      !authToken ||
      !selectedChatOrder?.backendOrderId
    ) {
      return;
    }

    let isCancelled = false;

    const syncMessages = async () => {
      try {
        const messages = await listOrderMessages(
          selectedChatOrder.backendOrderId!,
          authToken,
        );
        if (isCancelled) {
          return;
        }

        const mappedMessages = messages
          .map(mapBackendMessageToClientChatMessage)
          .filter((item) => item.text.trim().length > 0);
        setClientOrders((current) =>
          current.map((order) =>
            order.id === selectedChatOrder.id
              ? {
                  ...order,
                  messages: mappedMessages,
                }
              : order,
          ),
        );
      } catch {
        // Синхронизация чата не должна прерывать работу интерфейса.
      }
    };

    void syncMessages();
    const timer = setInterval(() => {
      void syncMessages();
    }, 5000);

    return () => {
      isCancelled = true;
      clearInterval(timer);
    };
  }, [authenticatedRole, authToken, selectedChatOrder?.backendOrderId, selectedChatOrder?.id]);

  useEffect(() => {
    if (
      authenticatedRole !== "specialist" ||
      !authToken ||
      !selectedSpecialistChatLead?.backendOrderId
    ) {
      return;
    }

    let isCancelled = false;

    const syncMessages = async () => {
      try {
        const messages = await listOrderMessages(
          selectedSpecialistChatLead.backendOrderId!,
          authToken,
        );
        if (isCancelled) {
          return;
        }

        const mappedMessages = messages
          .map(mapBackendMessageToClientChatMessage)
          .filter((item) => item.text.trim().length > 0);
        setSpecialistChatsByOrderId((current) => ({
          ...current,
          [selectedSpecialistChatLead.linkedOrderId]: mappedMessages,
        }));
      } catch {
        // Синхронизация чата не должна прерывать работу интерфейса.
      }
    };

    void syncMessages();
    const timer = setInterval(() => {
      void syncMessages();
    }, 5000);

    return () => {
      isCancelled = true;
      clearInterval(timer);
    };
  }, [
    authenticatedRole,
    authToken,
    selectedSpecialistChatLead?.backendOrderId,
    selectedSpecialistChatLead?.linkedOrderId,
  ]);

  async function handleAuthenticate() {
    if (phone.trim().length < 6) {
      setNotice(setNoticeState, "danger", "Введите номер полностью, чтобы запросить код.");
      return;
    }

    if (authRole === "client" && authStep === "request" && fullName.trim().length < 2) {
      setNotice(setNoticeState, "danger", "Введите имя, чтобы получить код в WhatsApp.");
      return;
    }

    if (authStep === "verify" && otpCode.trim().length !== 6) {
      setNotice(setNoticeState, "danger", "Введите 6-значный код из WhatsApp.");
      return;
    }

    setOtpPending(true);

    try {
      if (authStep === "request") {
        const otpResponse = await requestWhatsappOtp(
          authRole,
          phone.trim(),
          authRole === "client" ? fullName.trim() : undefined,
        );
        setAuthStep("verify");
        if (otpResponse.testCode) {
          setOtpCode(otpResponse.testCode);
        }
        setNotice(
          setNoticeState,
          otpResponse.testCode ? "info" : "success",
          otpResponse.testCode
            ? `WhatsApp недоступен. Тестовый код уже подставлен: ${otpResponse.testCode}. Нажмите «Подтвердить код».`
            : "Код отправлен в WhatsApp. Введите его, чтобы завершить вход.",
        );
        return;
      }

      const session = await verifyWhatsappOtp(
        authRole,
        phone.trim(),
        otpCode.trim(),
        authRole === "client" ? fullName.trim() : undefined,
      );
      await applyAuthenticatedSession(
        authRole,
        session.accessToken,
        session.refreshToken,
        session.user.sub,
      );
      await saveSessionToStorage({
        role: authRole,
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
        userId: session.user.sub,
      });
    } catch (error) {
      setNotice(
        setNoticeState,
        "danger",
        getHumanReadableError(error, "Не удалось подтвердить код через WhatsApp."),
      );
      return;
    } finally {
      setOtpPending(false);
    }

    setNotice(
      setNoticeState,
      "success",
      authRole === "client"
        ? "Профиль клиента открыт."
        : authRole === "specialist"
          ? "Профиль специалиста открыт."
          : "Профиль менеджера продаж открыт.",
    );
  }

  function handleResetAuthFlow() {
    setAuthStep("request");
    setOtpCode("");
    setNotice(setNoticeState, "info", "Введите номер и запросите код через WhatsApp.");
  }

  function handleChangeCategory(preset: CategoryPreset) {
    setDraftCategoryId(preset.id);
    setDraftQuery(preset.label);
    setDraftDescription(preset.prompt);
    setDraftAddress(preset.defaultAddress);
    setDraftPreferredWindow(preset.preferredWindow);
  }

  function handleCreateOrder() {
    const preset = getCreatePreset(draftCategoryId);
    const orderId = `order-${Date.now()}`;
    const leadId = `lead-${Date.now()}`;

    const newOrder: ClientOrder = {
      id: orderId,
      title: draftQuery.trim() || preset.leadTitle,
      category: preset.label,
      status: "Новый" as ClientOrder["status"],
      source: "Приложение" as ClientOrder["source"],
      description: draftDescription.trim(),
      addressStreet: draftAddress.split(",")[0]?.trim() || draftAddress,
      fullAddress: draftAddress,
      preferredWindow: draftPreferredWindow.trim() || preset.preferredWindow,
      priceLabel: preset.estimate,
      bonusReward: "+5000 бонусов после завершения",
      attachments: [],
      specialist: {
        name: specialistProfile.fullName,
        rating: "4.9",
        experience: specialistProfile.description ?? "Проверенный специалист ECO-SERVICE",
        city: specialistProfile.city,
        photos: ["Профиль", "Опыт", "Документы"],
      },
      messages: [
        {
          id: `msg-${orderId}`,
          author: "ECO-SERVICE",
          role: "system",
          text: "Новая заявка создана и передана в распределение.",
          time: "Сейчас",
        },
      ],
      calls: [],
      documents: [],
      rating: 0,
      review: "",
      showAppOffer: false,
    };

    const newLead: SpecialistLead = {
      id: leadId,
      linkedOrderId: orderId,
      title: newOrder.title,
      category: newOrder.category,
      status: "Новый" as SpecialistLead["status"],
      source: "Приложение" as SpecialistLead["source"],
      customerName: clientProfile.fullName,
      maskedPhone: "+7 *** *** ** **",
      street: newOrder.addressStreet,
      fullAddress: newOrder.fullAddress,
      preferredWindow: newOrder.preferredWindow,
      priceLabel: newOrder.priceLabel,
      brief: newOrder.description,
      attachments: [],
      transcript: "",
      summary: "Заявка создана клиентом в приложении.",
      nextAction: "Ожидает принятия специалистом.",
      timerLabel: "15 минут",
      callHistory: [],
      completionDraft: [
        {
          id: `${leadId}-item-1`,
          title: newOrder.title,
          price: "35000",
          warranty: "30",
        },
      ],
      accepted: false,
      started: false,
      refusalReason: "",
    };

    const persist = async () => {
      if (authToken && authUserId) {
        const backendOrder = await createOrder(
          {
            clientId: authUserId,
            categoryId: backendCategoryByPreset[draftCategoryId] ?? backendCategoryByPreset.cleaning,
            title: newOrder.title,
            description: newOrder.description,
            cityId: CONFIGURED_CITY_ID,
            street: newOrder.addressStreet,
            fullAddress: newOrder.fullAddress,
            preferredVisitAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
          },
          authToken,
        );

        const assignment = await createOrderAssignment(
          backendOrder.id,
          {
            specialistId: CONFIGURED_SPECIALIST_ID,
            assignmentType: "lead",
          },
          authToken,
        );

        newOrder.backendOrderId = backendOrder.id;
        newLead.backendOrderId = backendOrder.id;
        newLead.backendAssignmentId = assignment.id;
      }

      setClientOrders((current) => [newOrder, ...current]);
      setSpecialistLeads((current) => [newLead, ...current]);
      setClientTab("orders");
      setNotice(setNoticeState, "success", "Новая заявка создана.");
    };

    void persist().catch((error) => {
      setNotice(
        setNoticeState,
        "danger",
        getHumanReadableError(error, "Не удалось создать заявку в backend."),
      );
    });
  }

  async function handleAcceptLead(leadId: string) {
    const lead = specialistLeads.find((item) => item.id === leadId);
    if (!lead) {
      return;
    }

    try {
      if (authToken && lead.backendOrderId && lead.backendAssignmentId) {
        await acceptOrderAssignment(lead.backendOrderId, lead.backendAssignmentId, authToken);
      }
    } catch (error) {
      if (isAssignmentInvalidStatusError(error)) {
        setSpecialistLeads((current) => current.filter((item) => item.id !== leadId));
        setNotice(setNoticeState, "info", "Статус заявки уже изменился. Список действий обновлён.");
        return;
      }
      setNotice(
        setNoticeState,
        "danger",
        getHumanReadableError(error, "Не удалось принять заявку."),
      );
      return;
    }

    setSpecialistLeads((current) =>
      current.map((lead) =>
        lead.id === leadId
          ? {
              ...lead,
              accepted: true,
              nextAction: "Согласуйте детали и начните выполнение.",
            }
          : lead,
      ),
    );
    setSpecialistTab("orders");
    setNotice(setNoticeState, "success", "Заявка принята специалистом.");
  }

  // ТЗ раздел 4.3 пункт 3
  async function handleRejectLead(leadId: string) {
    const lead = specialistLeads.find((item) => item.id === leadId);
    if (!lead) {
      return;
    }

    try {
      if (authToken && lead.backendOrderId && lead.backendAssignmentId) {
        await rejectOrderAssignment(lead.backendOrderId, lead.backendAssignmentId, {}, authToken);
      }
    } catch (error) {
      if (isAssignmentInvalidStatusError(error)) {
        setSpecialistLeads((current) => current.filter((item) => item.id !== leadId));
        setNotice(setNoticeState, "info", "Статус заявки уже изменился. Список действий обновлён.");
        return;
      }
      setNotice(
        setNoticeState,
        "danger",
        getHumanReadableError(error, "Не удалось отклонить заявку."),
      );
      return;
    }

    setSpecialistLeads((current) =>
      current.map((item) =>
        item.id === leadId
          ? {
              ...item,
              accepted: false,
              started: false,
              status: activeLead.status as SpecialistLead["status"],
              nextAction: "Заявка возвращена в очередь и недоступна для принятия.",
            }
          : item,
      ),
    );
    setNotice(setNoticeState, "info", "Заявка отклонена и передана следующему специалисту.");
  }

  // ТЗ раздел 4.4 пункт 5
  async function handleStartLead() {
    if (!activeLead) {
      return;
    }

    try {
      if (authToken && activeLead.backendOrderId && activeLead.backendAssignmentId) {
        await startOrderAssignment(
          activeLead.backendOrderId,
          activeLead.backendAssignmentId,
          authToken,
        );
      }
    } catch (error) {
      if (isAssignmentInvalidStatusError(error)) {
        setSpecialistLeads((current) =>
          current.filter((item) => item.id !== activeLead.id),
        );
        setNotice(setNoticeState, "info", "Статус заявки уже изменился. Список действий обновлён.");
        return;
      }
      setNotice(
        setNoticeState,
        "danger",
        getHumanReadableError(error, "Не удалось начать выполнение."),
      );
      return;
    }

    setSpecialistLeads((current) =>
      current.map((lead) =>
        lead.id === activeLead.id
          ? {
              ...lead,
              started: true,
              status: "В работе" as SpecialistLead["status"],
              nextAction: "Работа начата. По завершении заполните гарантийный талон и акт.",
            }
          : lead,
      ),
    );

    setClientOrders((current) =>
      current.map((order) =>
        order.id === activeLead.linkedOrderId
          ? {
              ...order,
              status: "В работе" as ClientOrder["status"],
            }
          : order,
      ),
    );

    setSpecialistTab("orders");
    setNotice(setNoticeState, "success", "Заказ переведён в статус «В работе».");
  }

  function handleCall() {
    setNotice(
      setNoticeState,
      "info",
      "Звонок в демо не совершается, но в боевой версии идёт через IP-телефонию.",
    );
  }

  async function handleCompleteLead() {
    if (!activeLead) {
      return;
    }

    let documents = [
      {
        id: `${activeLead.id}-act`,
        title: "Акт выполненных работ",
        status: "PDF",
        updatedAt: "Сейчас",
      },
      {
        id: `${activeLead.id}-warranty`,
        title: "Гарантийный талон",
        status: "PDF",
        updatedAt: "Сейчас",
      },
    ];

    try {
      if (authToken && activeLead.backendOrderId && activeLead.backendAssignmentId) {
        const response = await completeOrderAssignment(
          activeLead.backendOrderId,
          activeLead.backendAssignmentId,
          {
            items: activeLead.completionDraft,
          },
          authToken,
        );

        if (response.documents.length > 0) {
          documents = response.documents.map((document) => ({
            id: document.id,
            title:
              document.type === "completion_act"
                ? "Акт выполненных работ"
                : "Гарантийный талон",
            status: "PDF",
            updatedAt: "Сейчас",
          }));
        }
      }
    } catch (error) {
      if (isAssignmentInvalidStatusError(error)) {
        setSpecialistLeads((current) =>
          current.filter((item) => item.id !== activeLead.id),
        );
        setNotice(setNoticeState, "info", "Статус заявки уже изменился. Список действий обновлён.");
        return;
      }
      setNotice(
        setNoticeState,
        "danger",
        getHumanReadableError(error, "Не удалось завершить заказ."),
      );
      return;
    }

    setSpecialistLeads((current) =>
      current.map((lead) =>
        lead.id === activeLead.id
          ? {
              ...lead,
              status: completedOrderStatus as SpecialistLead["status"],
              started: true,
              nextAction: "Документы сформированы и доступны клиенту.",
            }
          : lead,
      ),
    );

    setClientOrders((current) =>
      current.map((order) =>
        order.id === activeLead.linkedOrderId
          ? {
              ...order,
              status: completedOrderStatus as ClientOrder["status"],
              documents,
            }
          : order,
      ),
    );

    setNotice(
      setNoticeState,
      "success",
      "Заказ завершён. Акт и гарантийный талон доступны клиенту и специалисту.",
    );
  }

  // ТЗ раздел 3.3 пункты 1-6
  function handleSelectClientOrder(orderId: string) {
    setSelectedClientOrderId(orderId);
    setChatDraft("");
    const order = clientOrders.find((item) => item.id === orderId);
    setClientReviewDraft(order?.review ?? "");
    setClientReviewRating(order?.rating ?? 0);
  }

  async function handleSendClientChatMessage() {
    if (!selectedChatOrder) {
      setNotice(setNoticeState, "danger", "Сначала выберите заказ, чтобы написать сообщение.");
      return;
    }

    const body = chatDraft.trim();
    if (!body) {
      setNotice(setNoticeState, "danger", "Введите текст сообщения.");
      return;
    }

    const localMessage: ChatMessage = {
      id: `local-msg-${Date.now()}`,
      author: "Вы",
      role: "client",
      text: body,
      time: "Сейчас",
    };

    try {
      if (authToken && selectedChatOrder.backendOrderId) {
        const backendMessage = await createOrderMessage(
          selectedChatOrder.backendOrderId,
          {
            authorUserId: authUserId ?? undefined,
            authorRole: "client",
            messageType: "text",
            body,
          },
          authToken,
        );
        const mappedMessage = mapBackendMessageToClientChatMessage(backendMessage);
        setClientOrders((current) =>
          current.map((order) =>
            order.id === selectedChatOrder.id
              ? {
                  ...order,
                  messages: [...order.messages, mappedMessage],
                }
              : order,
          ),
        );
      } else {
        setClientOrders((current) =>
          current.map((order) =>
            order.id === selectedChatOrder.id
              ? {
                  ...order,
                  messages: [...order.messages, localMessage],
                }
              : order,
          ),
        );
      }

      setChatDraft("");
      setNotice(setNoticeState, "success", "Сообщение отправлено.");
    } catch (error) {
      setNotice(
        setNoticeState,
        "danger",
        getHumanReadableError(error, "Не удалось отправить сообщение."),
      );
    }
  }

  async function handleSendSpecialistChatMessage() {
    if (!selectedSpecialistChatLead) {
      setNotice(setNoticeState, "danger", "Нет выбранного заказа для переписки.");
      return;
    }

    if (!selectedSpecialistChatLead.accepted && !selectedSpecialistChatLead.started) {
      setNotice(
        setNoticeState,
        "danger",
        "Чат доступен только после принятия заявки специалистом.",
      );
      return;
    }

    const body = specialistChatDraft.trim();
    if (!body) {
      setNotice(setNoticeState, "danger", "Введите текст сообщения.");
      return;
    }

    const localMessage: ChatMessage = {
      id: `local-specialist-msg-${Date.now()}`,
      author: "Вы",
      role: "specialist",
      text: body,
      time: "Сейчас",
    };

    try {
      if (authToken && selectedSpecialistChatLead.backendOrderId) {
        const backendMessage = await createOrderMessage(
          selectedSpecialistChatLead.backendOrderId,
          {
            authorUserId: authUserId ?? undefined,
            authorRole: "specialist",
            messageType: "text",
            body,
          },
          authToken,
        );
        const mappedMessage = mapBackendMessageToClientChatMessage(backendMessage);
        setSpecialistChatsByOrderId((current) => ({
          ...current,
          [selectedSpecialistChatLead.linkedOrderId]: [
            ...(current[selectedSpecialistChatLead.linkedOrderId] ?? []),
            mappedMessage,
          ],
        }));
      } else {
        setSpecialistChatsByOrderId((current) => ({
          ...current,
          [selectedSpecialistChatLead.linkedOrderId]: [
            ...(current[selectedSpecialistChatLead.linkedOrderId] ?? []),
            localMessage,
          ],
        }));
      }

      setSpecialistChatDraft("");
      setNotice(setNoticeState, "success", "Сообщение отправлено клиенту.");
    } catch (error) {
      setNotice(
        setNoticeState,
        "danger",
        getHumanReadableError(error, "Не удалось отправить сообщение клиенту."),
      );
    }
  }

  // ТЗ раздел 3.3 пункт 6
  async function handleCancelClientOrder() {
    if (!selectedOrderInCurrentView) {
      return;
    }

    try {
      if (authToken && selectedOrderInCurrentView.backendOrderId) {
        await cancelOrder(selectedOrderInCurrentView.backendOrderId, {}, authToken);
      }
    } catch (error) {
      setNotice(
        setNoticeState,
        "danger",
        getHumanReadableError(error, "Не удалось отменить заказ."),
      );
      return;
    }

    setClientOrders((current) =>
      current.map((order) =>
        order.id === selectedOrderInCurrentView.id
          ? {
              ...order,
              status: canceledOrderStatus,
            }
          : order,
      ),
    );
    setClientOrdersView("archive");
    setNotice(setNoticeState, "info", "Заказ отменён.");
  }

  // ТЗ раздел 3.5 пункты 2-4
  async function handleSubmitClientReview() {
    if (!selectedOrderInCurrentView) {
      return;
    }

    if (clientReviewRating < 1) {
      setNotice(setNoticeState, "danger", "Выберите оценку от 1 до 5.");
      return;
    }

    try {
      if (authToken && authUserId && selectedOrderInCurrentView.backendOrderId) {
        await createOrderReview(
          selectedOrderInCurrentView.backendOrderId,
          {
            clientId: authUserId,
            rating: clientReviewRating,
            comment: clientReviewDraft.trim() || undefined,
          },
          authToken,
        );
      }
    } catch (error) {
      setNotice(
        setNoticeState,
        "danger",
        getHumanReadableError(error, "Не удалось сохранить оценку."),
      );
      return;
    }

    setClientOrders((current) =>
      current.map((order) =>
        order.id === selectedOrderInCurrentView.id
          ? {
              ...order,
              rating: clientReviewRating,
              review: clientReviewDraft.trim(),
            }
          : order,
      ),
    );
    setClientReviewDraft("");
    setNotice(setNoticeState, "success", "Отзыв и оценка сохранены.");
  }

  // ТЗ раздел 4.4.2 пункты 1-3
  function handleConfirmClientProfileChanges() {
    const normalizedBirthDate = normalizeProfileField(
      formatBirthDateInput(clientProfile.birthDate),
    );
    if (normalizedBirthDate && !/^\d{2}\.\d{2}\.\d{4}$/.test(normalizedBirthDate)) {
      setNotice(
        setNoticeState,
        "danger",
        "Дата рождения должна быть в формате ДД.ММ.ГГГГ.",
      );
      return;
    }

    setClientProfile((current) => ({
      ...current,
      fullName: normalizeProfileField(current.fullName),
      phone: formatKzPhoneInput(current.phone),
      email: normalizeProfileField(current.email),
      birthDate: normalizeProfileField(formatBirthDateInput(current.birthDate)),
      address: normalizeProfileField(current.address),
    }));

    setIsClientProfileEditOpen(false);
    setNotice(setNoticeState, "success", "Изменения профиля сохранены.");
  }
  async function handleRefuseLead() {
    if (!activeLead) {
      return;
    }

    const reason = specialistRefusalInput.trim();
    if (!reason) {
      setNotice(setNoticeState, "danger", "Укажите причину отказа от заявки.");
      return;
    }

    try {
      if (authToken && activeLead.backendOrderId && activeLead.backendAssignmentId) {
        await refuseOrderAssignment(
          activeLead.backendOrderId,
          activeLead.backendAssignmentId,
          { reason },
          authToken,
        );
      }
    } catch (error) {
      if (isAssignmentInvalidStatusError(error)) {
        setSpecialistLeads((current) =>
          current.filter((item) => item.id !== activeLead.id),
        );
        setNotice(setNoticeState, "info", "Статус заявки уже изменился. Список действий обновлён.");
        return;
      }
      setNotice(
        setNoticeState,
        "danger",
        getHumanReadableError(error, "Не удалось отказаться от заявки."),
      );
      return;
    }

    setSpecialistLeads((current) =>
      current.map((lead) =>
        lead.id === activeLead.id
          ? {
              ...lead,
              accepted: false,
              started: false,
              status: "Refused" as unknown as SpecialistLead["status"],
              refusalReason: reason,
              nextAction: "Заявка возвращена в систему с указанием причины отказа.",
            }
          : lead,
      ),
    );
    setSpecialistRefusalInput("");
    setNotice(setNoticeState, "info", "Отказ сохранен и передан следующему специалисту.");
  }

  async function openDocument(url?: string) {
    if (!url) {
      return;
    }
    await Linking.openURL(url);
  }

  function renderAuth() {
    return (
      <View style={styles.stackLg}>
        <View style={[styles.card, styles.heroCard]}>
          <Text style={styles.heroEyebrow}>ECO-SERVICE</Text>
          <Text style={styles.heroTitle}>Кабинет клиента и специалиста</Text>
          <Text style={styles.heroDescription}>
            Вход по номеру телефона, создание заказа, работа по заявке и документы.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Вход</Text>
          <View style={styles.segmentRow}>
            {[
              { role: "client" as const, label: "Клиент", testId: "auth-role-client" },
              {
                role: "specialist" as const,
                label: "Специалист",
                testId: "auth-role-specialist",
              },
              {
                role: "sales_manager" as const,
                label: "Менеджер продаж",
                testId: "auth-role-sales-manager",
              },
            ].map((item) => (
              <Pressable
                key={item.role}
                testID={item.testId}
                style={[
                  styles.segmentButton,
                  authRole === item.role && styles.segmentButtonActive,
                ]}
                onPress={() => setAuthRole(item.role)}
              >
                <Text
                  style={[
                    styles.segmentText,
                    authRole === item.role && styles.segmentTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <TextInput
              value={phone}
              onChangeText={(value) => setPhone(formatKzPhoneInput(value))}
              style={styles.input}
              placeholder="+7 777 123 45 67"
              placeholderTextColor={colors.mutedInk}
              keyboardType="phone-pad"
              autoComplete="tel"
              textContentType="telephoneNumber"
            />

          {authRole === "client" && authStep === "request" ? (
            <TextInput
              value={fullName}
              onChangeText={setFullName}
              style={styles.input}
              placeholder="Имя и фамилия"
              placeholderTextColor={colors.mutedInk}
            />
          ) : null}

          {authStep === "verify" ? (
            <TextInput
              value={otpCode}
              onChangeText={setOtpCode}
              style={styles.input}
              placeholder="Код из WhatsApp"
              placeholderTextColor={colors.mutedInk}
              keyboardType="number-pad"
              maxLength={6}
            />
          ) : null}

          <Pressable
            testID={
              authRole === "client"
                ? "auth-submit-client"
                : authRole === "specialist"
                  ? "auth-submit-specialist"
                  : "auth-submit-sales-manager"
            }
            style={styles.primaryButton}
            onPress={handleAuthenticate}
            disabled={otpPending}
          >
            <Text style={styles.primaryButtonText}>
              {otpPending
                ? "Подождите..."
                : authStep === "request"
                  ? "Получить код в WhatsApp"
                  : "Подтвердить код"}
            </Text>
          </Pressable>

          {authStep === "verify" ? (
            <Pressable style={styles.secondaryButton} onPress={handleResetAuthFlow}>
              <Text style={styles.secondaryButtonText}>Изменить номер</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  function renderClient() {
    return (
      <View style={styles.stackLg}>
        <View style={styles.tabRow}>
          {clientTabs.map((tab) => (
            <Pressable
              key={tab.id}
              testID={`client-tab-${tab.id}`}
              style={[styles.tabButton, clientTab === tab.id && styles.tabButtonActive]}
              onPress={() => setClientTab(tab.id)}
            >
              <Text
                style={[styles.tabText, clientTab === tab.id && styles.tabTextActive]}
              >
                {tab.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {clientTab === "create" ? (
          <View style={styles.stackLg}>
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Какая услуга или товар вам нужен?</Text>
              <Text style={styles.sectionText}>
                Опишите задачу и подтвердите заявку.
              </Text>
            </View>

            <View style={styles.card}>
              <View style={styles.segmentRow}>
                {categoryPresets.map((preset) => (
                  <Pressable
                    key={preset.id}
                    style={[
                      styles.segmentButton,
                      draftCategoryId === preset.id && styles.segmentButtonActive,
                    ]}
                    onPress={() => handleChangeCategory(preset)}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        draftCategoryId === preset.id && styles.segmentTextActive,
                      ]}
                    >
                      {preset.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <TextInput
                value={draftQuery}
                onChangeText={setDraftQuery}
                style={styles.input}
                placeholder="Например: клининг, электрик, ремонт техники"
                placeholderTextColor={colors.mutedInk}
              />
              <TextInput
                value={draftDescription}
                onChangeText={setDraftDescription}
                style={[styles.input, styles.inputTall]}
                multiline
                placeholder="Опишите задачу, что случилось и что нужно сделать"
                placeholderTextColor={colors.mutedInk}
              />
              <TextInput
                value={draftAddress}
                onChangeText={setDraftAddress}
                style={styles.input}
                placeholder="Адрес: улица, дом, квартира или офис"
                placeholderTextColor={colors.mutedInk}
              />
              <TextInput
                value={draftPreferredWindow}
                onChangeText={setDraftPreferredWindow}
                style={styles.input}
                placeholder="Когда удобно: сегодня 18:00-21:00, завтра после 12:00"
                placeholderTextColor={colors.mutedInk}
              />

              <Pressable
                testID="client-create-order"
                style={styles.primaryButton}
                onPress={handleCreateOrder}
              >
                <Text style={styles.primaryButtonText}>Создать заказ</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {false && clientTab === "orders" ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Активные заказы</Text>
            {clientOrders.map((order) => (
              <View key={order.id} style={styles.listCard}>
                <Text style={styles.cardTitle}>{order.title}</Text>
                <Text style={styles.sectionText}>{order.status}</Text>
                <Text style={styles.sectionText}>{order.fullAddress}</Text>
                {order.documents.map((document) => (
                  <Pressable
                    key={document.id}
                    style={styles.inlineButton}
                    onPress={() => openDocument(document.downloadUrl)}
                  >
                    <Text style={styles.inlineButtonText}>{document.title}</Text>
                  </Pressable>
                ))}
              </View>
            ))}
          </View>
        ) : null}

        {clientTab === "orders" ? (
          <View style={styles.stackLg}>
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Заказы клиента</Text>
              <View style={styles.segmentRow}>
                <Pressable
                  style={[
                    styles.segmentButton,
                    clientOrdersView === "active" && styles.segmentButtonActive,
                  ]}
                  onPress={() => setClientOrdersView("active")}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      clientOrdersView === "active" && styles.segmentTextActive,
                    ]}
                  >
                    Активные
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.segmentButton,
                    clientOrdersView === "archive" && styles.segmentButtonActive,
                  ]}
                  onPress={() => setClientOrdersView("archive")}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      clientOrdersView === "archive" && styles.segmentTextActive,
                    ]}
                  >
                    Архив
                  </Text>
                </Pressable>
              </View>

              {(clientOrdersView === "active" ? activeClientOrders : archivedClientOrders).map(
                (order) => (
                  <Pressable
                    key={order.id}
                    style={styles.listCard}
                    onPress={() => handleSelectClientOrder(order.id)}
                  >
                    <Text style={styles.cardTitle}>{order.title}</Text>
                    <Text style={styles.sectionText}>{order.status}</Text>
                    <Text style={styles.sectionText}>{order.fullAddress}</Text>
                  </Pressable>
                ),
              )}
              {(clientOrdersView === "active" ? activeClientOrders : archivedClientOrders).length ===
              0 ? (
                <Text style={styles.sectionText}>Пока нет заказов в этом разделе.</Text>
              ) : null}
            </View>

            {selectedOrderInCurrentView ? (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Детали заказа</Text>
                <Text style={styles.cardTitle}>{selectedOrderInCurrentView.title}</Text>
                <Text style={styles.sectionText}>{selectedOrderInCurrentView.description}</Text>
                <Text style={styles.sectionText}>{selectedOrderInCurrentView.preferredWindow}</Text>
                <Text style={styles.sectionText}>{selectedOrderInCurrentView.priceLabel}</Text>
                <Text style={styles.sectionText}>{selectedOrderInCurrentView.bonusReward}</Text>

                {selectedOrderInCurrentView.specialist ? (
                  <Pressable
                    style={styles.listCard}
                    onPress={() =>
                      setSelectedSpecialistOrderId((current) =>
                        current === selectedOrderInCurrentView.id
                          ? null
                          : selectedOrderInCurrentView.id,
                      )
                    }
                  >
                    <Text style={styles.cardTitle}>{selectedOrderInCurrentView.specialist.name}</Text>
                    <Text style={styles.sectionText}>
                      {selectedOrderInCurrentView.specialist.experience}
                    </Text>
                    <Text style={styles.sectionText}>
                      {`Рейтинг: ${selectedOrderInCurrentView.specialist.rating} • ${selectedOrderInCurrentView.specialist.city}`}
                    </Text>
                    <Text style={styles.helperText}>
                      Нажмите, чтобы посмотреть профиль специалиста.
                    </Text>

                    {selectedSpecialistOrderId === selectedOrderInCurrentView.id ? (
                      <View style={styles.stackSm}>
                        <Text style={styles.cardTitle}>Профиль специалиста</Text>
                        <Text style={styles.sectionText}>
                          {`Опыт: ${selectedOrderInCurrentView.specialist.experience}`}
                        </Text>
                        <Text style={styles.sectionText}>
                          {`Город: ${selectedOrderInCurrentView.specialist.city}`}
                        </Text>
                        <Text style={styles.sectionText}>
                          {`Материалы: ${selectedOrderInCurrentView.specialist.photos.join(", ") || "данных нет"}`}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                ) : null}

                {selectedOrderInCurrentView.attachments.length > 0 ? (
                  <View style={styles.stackLg}>
                    <Text style={styles.cardTitle}>Вложения</Text>
                    {selectedOrderInCurrentView.attachments.map((attachment) => (
                      <Text key={attachment.id} style={styles.sectionText}>
                        {`${attachment.kind}: ${attachment.label}`}
                      </Text>
                    ))}
                  </View>
                ) : null}

                {selectedOrderInCurrentView.documents.length > 0 ? (
                  <View style={styles.stackLg}>
                    <Text style={styles.cardTitle}>Документы</Text>
                    {selectedOrderInCurrentView.documents.map((document) => (
                      <Pressable
                        key={document.id}
                        style={styles.inlineButton}
                        onPress={() => openDocument(document.downloadUrl)}
                      >
                        <Text style={styles.inlineButtonText}>{document.title}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}

                {selectedOrderInCurrentView.status !== completedOrderStatus &&
                selectedOrderInCurrentView.status !== canceledOrderStatus ? (
                  <Pressable
                    style={styles.destructiveButtonSoft}
                    onPress={() => void handleCancelClientOrder()}
                  >
                    <Text style={styles.destructiveButtonSoftText}>Отменить заказ</Text>
                  </Pressable>
                ) : null}

                {selectedOrderInCurrentView.status === completedOrderStatus ? (
                  <View style={styles.stackLg}>
                    <Text style={styles.cardTitle}>Оценка и отзыв</Text>
                    <View style={styles.segmentRow}>
                      {[1, 2, 3, 4, 5].map((value) => (
                        <Pressable
                          key={value}
                          style={[
                            styles.segmentButton,
                            clientReviewRating >= value && styles.segmentButtonActive,
                          ]}
                          onPress={() => setClientReviewRating(value)}
                        >
                          <Text
                            style={[
                              styles.segmentText,
                              clientReviewRating >= value && styles.segmentTextActive,
                            ]}
                          >
                            {`${value}\u2605`}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <TextInput
                      style={[styles.input, styles.inputTall]}
                      value={clientReviewDraft}
                      onChangeText={setClientReviewDraft}
                      placeholder="Комментарий к отзыву"
                      placeholderTextColor={colors.mutedInk}
                      multiline
                    />
                    <Pressable
                      style={styles.primaryButton}
                      onPress={() => void handleSubmitClientReview()}
                    >
                      <Text style={styles.primaryButtonText}>Сохранить оценку</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        {clientTab === "chat" ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Чат с исполнителем</Text>
            {activeClientOrders.length > 0 ? (
              <View style={styles.stackSm}>
                <Text style={styles.helperText}>Выберите заказ для переписки</Text>
                <View style={styles.segmentRow}>
                  {activeClientOrders.map((order) => (
                    <Pressable
                      key={order.id}
                      style={[
                        styles.segmentButton,
                        selectedChatOrder?.id === order.id && styles.segmentButtonActive,
                      ]}
                      onPress={() => handleSelectClientOrder(order.id)}
                    >
                      <Text
                        style={[
                          styles.segmentText,
                          selectedChatOrder?.id === order.id && styles.segmentTextActive,
                        ]}
                      >
                        {order.title}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : (
              <Text style={styles.sectionText}>
                Нет активных заказов для переписки. Создайте новую заявку во вкладке «Создать».
              </Text>
            )}

            <View style={styles.chatSystemBlock}>
              <Text style={styles.chatSystemTitle}>Статус чата</Text>
              <Text style={styles.sectionText}>
                {selectedChatOrder
                  ? "Чат привязан к выбранному заказу. Ниже показана история сообщений."
                  : "Сначала выберите заказ, чтобы открыть историю переписки."}
              </Text>
            </View>

            <View style={styles.chatHistory}>
              <Text style={styles.cardTitle}>История сообщений</Text>
              {(selectedChatOrder?.messages ?? []).length > 0 ? (
                (selectedChatOrder?.messages ?? []).map((message) => {
                  const isClientMessage = message.role === "client";
                  const isSystemMessage = message.role === "system";

                  return (
                    <View
                      key={message.id}
                      style={[
                        styles.chatBubbleRow,
                        isClientMessage ? styles.chatBubbleRowRight : styles.chatBubbleRowLeft,
                      ]}
                    >
                      <View
                        style={[
                          styles.chatBubble,
                          isClientMessage
                            ? styles.chatBubbleClient
                            : isSystemMessage
                              ? styles.chatBubbleSystem
                              : styles.chatBubbleSpecialist,
                        ]}
                        >
                          <Text style={styles.chatBubbleMeta}>
                          {`${message.author} · ${message.time}`}
                          </Text>
                          <Text style={styles.chatBubbleText}>{message.text}</Text>
                        </View>
                    </View>
                  );
                })
              ) : (
                <View style={styles.chatEmptyState}>
                  <Text style={styles.cardTitle}>Сообщений пока нет</Text>
                  <Text style={styles.sectionText}>
                    Когда исполнитель ответит, переписка появится здесь.
                  </Text>
                </View>
              )}
            </View>

            <View style={styles.chatComposer}>
              <Text style={styles.chatSystemTitle}>Поле ввода</Text>
              <View style={styles.chatComposerRow}>
                <TextInput
                  style={styles.chatComposerInput}
                  value={chatDraft}
                  onChangeText={setChatDraft}
                  placeholder={
                    selectedChatOrder
                      ? "Введите сообщение"
                      : "Выберите заказ, чтобы открыть чат"
                  }
                  placeholderTextColor={colors.mutedInk}
                  editable={Boolean(selectedChatOrder)}
                  multiline
                />
                <Pressable
                  style={[
                    styles.chatComposerButton,
                    !(selectedChatOrder && chatDraft.trim()) &&
                      styles.chatComposerButtonDisabled,
                  ]}
                  onPress={() => void handleSendClientChatMessage()}
                  disabled={!(selectedChatOrder && chatDraft.trim())}
                >
                  <Text
                    style={[
                      styles.chatComposerButtonText,
                      selectedChatOrder && chatDraft.trim()
                        ? styles.chatComposerButtonTextActive
                        : styles.chatComposerButtonTextInactive,
                    ]}
                  >
                    Отправить
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : null}

        {clientTab === "profile" ? (
          <View style={styles.profileCompactContainer}>
            <View style={styles.profileHeroCard}>
              <View style={styles.profileAvatar}>
                <Text style={styles.profileAvatarText}>
                  {getNameInitials(clientProfile.fullName)}
                </Text>
              </View>
              <Text style={styles.profileHeaderLabel}>Профиль клиента</Text>
              <Text style={styles.profileName}>
                {clientProfile.fullName.trim() || "Клиент ECO-SERVICE"}
              </Text>
              <Text style={styles.profilePhone}>
                {clientProfile.phone.trim() || "Номер не указан"}
              </Text>
              <Pressable
                style={[styles.profileActionButton, styles.profileActionButtonWide]}
                onPress={() => setIsClientProfileEditOpen(true)}
              >
                <Text style={styles.primaryButtonText}>Редактировать</Text>
              </Pressable>
              <Text style={styles.helperText}>
                Если поле не заполнено, в карточке ниже будет показано "Не заполнено".
              </Text>
            </View>

            <View style={styles.profileTileGrid}>
              <View style={styles.profileTile}>
                <Text style={styles.profileTileLabel}>Email</Text>
                <Text style={styles.profileTileValue}>
                  {displayProfileField(clientProfile.email)}
                </Text>
              </View>
              <View style={styles.profileTile}>
                <Text style={styles.profileTileLabel}>Дата рождения</Text>
                <Text style={styles.profileTileValue}>
                  {displayProfileField(clientProfile.birthDate)}
                </Text>
              </View>
              <View style={styles.profileTile}>
                <Text style={styles.profileTileLabel}>Адрес</Text>
                <Text style={styles.profileTileValue}>
                  {displayProfileField(clientProfile.address)}
                </Text>
              </View>
              <View style={styles.profileTile}>
                <Text style={styles.profileTileLabel}>Бонусов</Text>
                <Text style={styles.profileTileValue}>
                  {String(clientProfile.bonuses).trim() || "0 бонусов"}
                </Text>
              </View>
            </View>

            <View style={styles.profileStatsCard}>
              <View style={styles.profileStatItem}>
                <Text style={styles.profileTileLabel}>Активных заказов</Text>
                <Text style={styles.profileStatValue}>{activeClientOrders.length}</Text>
              </View>
              <View style={styles.profileStatDivider} />
              <View style={styles.profileStatItem}>
                <Text style={styles.profileTileLabel}>В архиве</Text>
                <Text style={styles.profileStatValue}>{archivedClientOrders.length}</Text>
              </View>
            </View>

            {isClientProfileEditOpen ? (
              <View style={styles.profileEditCard}>
                <Text style={styles.cardTitle}>Редактирование</Text>
                <Text style={styles.helperText}>
                  Заполните поля и нажмите "Подтвердить изменения".
                </Text>
                <TextInput
                  style={styles.input}
                  value={clientProfile.fullName}
                  onChangeText={(value) =>
                    setClientProfile((current) => ({ ...current, fullName: value }))
                  }
                  placeholder="Введите имя и фамилию"
                  placeholderTextColor={colors.mutedInk}
                />
                <TextInput
                  style={styles.input}
                  value={clientProfile.phone}
                  onChangeText={(value) =>
                    setClientProfile((current) => ({
                      ...current,
                      phone: formatKzPhoneInput(value),
                    }))
                  }
                  placeholder="+7 777 123 45 67"
                  placeholderTextColor={colors.mutedInk}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  textContentType="telephoneNumber"
                />
                <TextInput
                  style={styles.input}
                  value={clientProfile.email}
                  onChangeText={(value) =>
                    setClientProfile((current) => ({ ...current, email: value }))
                  }
                  placeholder="Введите email"
                  placeholderTextColor={colors.mutedInk}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  textContentType="emailAddress"
                />
                <TextInput
                  style={styles.input}
                  value={clientProfile.birthDate}
                  onChangeText={(value) =>
                    setClientProfile((current) => ({
                      ...current,
                      birthDate: formatBirthDateInput(value),
                    }))
                  }
                  placeholder="ДД.ММ.ГГГГ"
                  placeholderTextColor={colors.mutedInk}
                  keyboardType="number-pad"
                />
                <TextInput
                  style={styles.input}
                  value={clientProfile.address}
                  onChangeText={(value) =>
                    setClientProfile((current) => ({ ...current, address: value }))
                  }
                  placeholder="Введите адрес"
                  placeholderTextColor={colors.mutedInk}
                />
                <Pressable
                  style={styles.primaryButton}
                  onPress={handleConfirmClientProfileChanges}
                >
                  <Text style={styles.primaryButtonText}>Подтвердить изменения</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    );
  }

  function renderSpecialist() {
    return (
      <View style={styles.stackLg}>
        {specialistProfile.showPaymentWarning ? (
          <View style={[styles.notice, styles.noticeDanger]}>
            <Text style={styles.noticeText}>{specialistProfile.paymentBanner}</Text>
            {specialistProfile.nextPaymentDate ? (
              <Text style={styles.sectionText}>
                {`\u0411\u043b\u0438\u0436\u0430\u0439\u0448\u0430\u044f \u0434\u0430\u0442\u0430 \u043e\u043f\u043b\u0430\u0442\u044b: ${
                  formatBackendDateLabel(specialistProfile.nextPaymentDate) ??
                  specialistProfile.nextPaymentDate
                }`}
              </Text>
            ) : null}
          </View>
        ) : null}
        <View style={styles.specialistTabRow}>
          {specialistTabs.map((tab) => (
            <Pressable
              key={tab.id}
              testID={`specialist-tab-${tab.id}`}
              style={[
                styles.specialistTabButton,
                specialistTab === tab.id && styles.specialistTabButtonActive,
              ]}
              onPress={() => setSpecialistTab(tab.id)}
            >
              <Text
                style={[
                  styles.specialistTabText,
                  specialistTab === tab.id && styles.specialistTabTextActive,
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {specialistTab === "intake" ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Лента заявок без раскрытия телефона</Text>
            {specialistLeads.map((lead) => (
              <View key={lead.id} style={styles.listCard}>
                <Text style={styles.cardTitle}>{lead.title}</Text>
                <Text style={styles.sectionText}>{lead.street}</Text>
                <Text style={styles.sectionText}>{lead.nextAction}</Text>
                {!lead.accepted ? (
                  <View style={styles.stackLg}>
                    <Pressable
                    testID={`specialist-intake-accept-${lead.id}`}
                    style={styles.primaryButton}
                    onPress={() => void handleAcceptLead(lead.id)}
                  >
                    <Text style={styles.primaryButtonText}>Принять</Text>
                  </Pressable>
                    <Pressable
                    style={styles.secondaryButton}
                    onPress={() => void handleRejectLead(lead.id)}
                  >
                    <Text style={styles.secondaryButtonText}>Отклонить</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ))}
            {specialistLeads.length === 0 ? (
              <Text style={styles.sectionText}>Новых заявок пока нет.</Text>
            ) : null}
          </View>
        ) : null}

        {specialistTab === "orders" ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Текущая работа</Text>
            {activeLead ? (
              <View style={styles.listCard}>
                <Text style={styles.cardTitle}>{activeLead.title}</Text>
                <Text style={styles.sectionText}>{activeLead.fullAddress}</Text>
                <Text style={styles.sectionText}>{activeLead.nextAction}</Text>
                {canStartActiveLead ? (
                  <Pressable
                    testID="specialist-start-order"
                    style={styles.primaryButton}
                    onPress={() => void handleStartLead()}
                  >
                    <Text style={styles.primaryButtonText}>Начать выполнение</Text>
                  </Pressable>
                ) : null}

                {canCallActiveLead || canCompleteActiveLead ? (
                  <View style={styles.specialistActionRow}>
                    {canCallActiveLead ? (
                      <Pressable
                        testID="specialist-call-order"
                        style={[styles.secondaryButton, styles.specialistActionButton]}
                        onPress={handleCall}
                      >
                        <Text style={styles.secondaryButtonText}>Позвонить</Text>
                      </Pressable>
                    ) : null}
                    {canCompleteActiveLead ? (
                      <Pressable
                        testID="specialist-complete-order"
                        style={[styles.primaryButton, styles.specialistActionButton]}
                        onPress={() => void handleCompleteLead()}
                      >
                        <Text style={styles.primaryButtonText}>Завершить</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}

                {canRefuseActiveLead ? (
                  <View style={styles.specialistRefusalSection}>
                    <TextInput
                      style={[styles.input, styles.specialistRefusalInput]}
                      value={specialistRefusalInput}
                      onChangeText={setSpecialistRefusalInput}
                      placeholder="Укажите причину отказа"
                      placeholderTextColor={colors.mutedInk}
                      multiline
                    />
                    <Pressable
                      style={styles.destructiveButtonSoft}
                      onPress={() => void handleRefuseLead()}
                    >
                      <Text style={styles.destructiveButtonSoftText}>Отказаться от заявки</Text>
                    </Pressable>
                  </View>
                ) : null}
                {!canStartActiveLead && !canCompleteActiveLead && !canRefuseActiveLead ? (
                  <Text style={styles.helperText}>
                    Для этой заявки действия недоступны в текущем статусе.
                  </Text>
                ) : null}
                {specialistLeads.some(
                  (lead) =>
                    lead.id !== activeLead.id &&
                    (lead.started || Boolean(lead.refusalReason) || !lead.accepted),
                ) ? (
                  <View style={styles.stackLg}>
                    <Text style={styles.cardTitle}>Другие заявки</Text>
                    {specialistLeads
                      .filter(
                        (lead) =>
                          lead.id !== activeLead.id &&
                          (lead.started || Boolean(lead.refusalReason) || !lead.accepted),
                      )
                      .map((lead) => (
                        <View key={lead.id} style={styles.listCard}>
                          <Text style={styles.cardTitle}>{lead.title}</Text>
                          <Text style={styles.sectionText}>{lead.status}</Text>
                          {lead.refusalReason ? (
                            <Text style={styles.sectionText}>{lead.refusalReason}</Text>
                          ) : null}
                        </View>
                      ))}
                  </View>
                ) : null}
              </View>
            ) : (
              <Text style={styles.sectionText}>Активных заявок нет.</Text>
            )}

            <View style={styles.stackLg}>
              <Text style={styles.sectionTitle}>Чат с клиентом</Text>
              {specialistChatLeads.length > 0 ? (
                <View style={styles.stackSm}>
                  <Text style={styles.helperText}>Выберите заказ для переписки</Text>
                  <View style={styles.segmentRow}>
                    {specialistChatLeads.map((lead) => (
                      <Pressable
                        key={lead.id}
                        style={[
                          styles.segmentButton,
                          selectedSpecialistChatLead?.id === lead.id &&
                            styles.segmentButtonActive,
                        ]}
                        onPress={() => {
                          setSpecialistChatOrderId(lead.linkedOrderId);
                          setSpecialistChatDraft("");
                        }}
                      >
                        <Text
                          style={[
                            styles.segmentText,
                            selectedSpecialistChatLead?.id === lead.id &&
                              styles.segmentTextActive,
                          ]}
                        >
                          {lead.title}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : (
                <Text style={styles.sectionText}>
                  Чат появится после принятия заявки во вкладке «Заявки».
                </Text>
              )}

              <View style={styles.chatSystemBlock}>
                <Text style={styles.chatSystemTitle}>Статус чата</Text>
                <Text style={styles.sectionText}>
                  {selectedSpecialistChatLead
                    ? "Переписка привязана к выбранной заявке."
                    : "Выберите активную заявку, чтобы открыть чат."}
                </Text>
              </View>

              <View style={styles.chatHistory}>
                <Text style={styles.cardTitle}>История сообщений</Text>
                {selectedSpecialistChatMessages.length > 0 ? (
                  selectedSpecialistChatMessages.map((message) => {
                    const isSpecialistMessage = message.role === "specialist";
                    const isSystemMessage = message.role === "system";

                    return (
                      <View
                        key={message.id}
                        style={[
                          styles.chatBubbleRow,
                          isSpecialistMessage
                            ? styles.chatBubbleRowRight
                            : styles.chatBubbleRowLeft,
                        ]}
                      >
                        <View
                          style={[
                            styles.chatBubble,
                            isSpecialistMessage
                              ? styles.chatBubbleClient
                              : isSystemMessage
                                ? styles.chatBubbleSystem
                                : styles.chatBubbleSpecialist,
                          ]}
                        >
                          <Text style={styles.chatBubbleMeta}>
                            {`${message.author} · ${message.time}`}
                          </Text>
                          <Text style={styles.chatBubbleText}>{message.text}</Text>
                        </View>
                      </View>
                    );
                  })
                ) : (
                  <View style={styles.chatEmptyState}>
                    <Text style={styles.cardTitle}>Сообщений пока нет</Text>
                    <Text style={styles.sectionText}>
                      После первого сообщения история появится здесь.
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.chatComposer}>
                <Text style={styles.chatSystemTitle}>Поле ввода</Text>
                <View style={styles.chatComposerRow}>
                  <TextInput
                    style={styles.chatComposerInput}
                    value={specialistChatDraft}
                    onChangeText={setSpecialistChatDraft}
                    placeholder={
                      selectedSpecialistChatLead
                        ? "Введите сообщение клиенту"
                        : "Выберите заявку, чтобы открыть чат"
                    }
                    placeholderTextColor={colors.mutedInk}
                    editable={Boolean(selectedSpecialistChatLead)}
                    multiline
                  />
                  <Pressable
                    style={[
                      styles.chatComposerButton,
                      !(
                        selectedSpecialistChatLead &&
                        specialistChatDraft.trim().length > 0
                      ) && styles.chatComposerButtonDisabled,
                    ]}
                    onPress={() => void handleSendSpecialistChatMessage()}
                    disabled={
                      !(
                        selectedSpecialistChatLead &&
                        specialistChatDraft.trim().length > 0
                      )
                    }
                  >
                    <Text
                      style={[
                        styles.chatComposerButtonText,
                        selectedSpecialistChatLead &&
                        specialistChatDraft.trim().length > 0
                          ? styles.chatComposerButtonTextActive
                          : styles.chatComposerButtonTextInactive,
                      ]}
                    >
                      Отправить
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </View>
        ) : null}

        {specialistTab === "calls" ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Голосовые обращения и эскалации</Text>
            <Text style={styles.sectionText}>
              История звонков и пропусков отображается в этом разделе.
            </Text>
          </View>
        ) : null}

        {specialistTab === "profile" ? (
          <View style={styles.profileCompactContainer}>
            <View style={styles.profileHeroCard}>
              <View style={styles.profileAvatar}>
                <Text style={styles.profileAvatarText}>
                  {getNameInitials(specialistProfile.fullName)}
                </Text>
              </View>
              <Text style={styles.profileHeaderLabel}>Профиль специалиста</Text>
              <Text style={styles.profileName}>
                {specialistProfile.fullName.trim() || "Специалист ECO-SERVICE"}
              </Text>
              <Text style={styles.profilePhone}>
                {specialistProfile.phone.trim() || "Номер не указан"}
              </Text>
              <Pressable
                style={styles.profileSecondaryAction}
                onPress={() => setIsSpecialistProfileEditOpen((value) => !value)}
              >
                <Text style={styles.secondaryButtonText}>
                  {isSpecialistProfileEditOpen ? "Скрыть редактирование" : "Редактировать"}
                </Text>
              </Pressable>
            </View>

            <View style={styles.profileTileGrid}>
              <View style={styles.profileTile}>
                <Text style={styles.profileTileLabel}>Город</Text>
                <Text style={styles.profileTileValue}>
                  {specialistProfile.city.trim() || "Не указан"}
                </Text>
              </View>
              <View style={styles.profileTile}>
                <Text style={styles.profileTileLabel}>Статус</Text>
                <Text style={styles.profileTileValue}>
                  {specialistProfile.paymentBanner.trim() || "Не указан"}
                </Text>
              </View>
              <View style={[styles.profileTile, styles.profileTileFull]}>
                <Text style={styles.profileTileLabel}>Услуга / категория</Text>
                <Text style={styles.profileTileValue}>
                  {specialistProfile.categories.join(", ").trim() || "Не указана"}
                </Text>
              </View>
              <View style={styles.profileTile}>
                <Text style={styles.profileTileLabel}>Тестовый период</Text>
                <Text style={styles.profileTileValue}>
                  {specialistProfile.contractNote.trim() || "Не указан"}
                </Text>
              </View>
              <View style={styles.profileTile}>
                <Text style={styles.profileTileLabel}>Бонусы</Text>
                <Text style={styles.profileTileValue}>
                  {String(specialistProfile.bonuses).trim() || "0 бонусов"}
                </Text>
              </View>
            </View>

            {isSpecialistProfileEditOpen ? (
              <View style={styles.profileEditCard}>
                <Text style={styles.cardTitle}>Редактирование</Text>
                <TextInput
                  style={styles.input}
                  value={specialistProfile.fullName}
                  onChangeText={(value) =>
                    setSpecialistProfile((current) => ({ ...current, fullName: value }))
                  }
                  placeholder="ФИО"
                  placeholderTextColor={colors.mutedInk}
                />
                <TextInput
                  style={styles.input}
                  value={specialistProfile.phone}
                  onChangeText={(value) =>
                    setSpecialistProfile((current) => ({
                      ...current,
                      phone: formatKzPhoneInput(value),
                    }))
                  }
                  placeholder="Телефон"
                  placeholderTextColor={colors.mutedInk}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  textContentType="telephoneNumber"
                />
                <TextInput
                  style={styles.input}
                  value={specialistProfile.city}
                  onChangeText={(value) =>
                    setSpecialistProfile((current) => ({ ...current, city: value }))
                  }
                  placeholder="Город"
                  placeholderTextColor={colors.mutedInk}
                />
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    );
  }

  function renderSalesManager() {
    const pendingSpecialists = managedSpecialists.filter((item) => !item.isApproved);
    const approvedSpecialists = managedSpecialists.filter((item) => item.isApproved);
    const visibleSpecialists =
      salesManagerTab === "specialists" ? managedSpecialists : pendingSpecialists.slice(0, 3);

    return (
      <View style={styles.stackLg}>
        <View style={styles.tabRow}>
          {salesManagerTabs.map((tab) => (
            <Pressable
              key={tab.id}
              style={[styles.tabButton, salesManagerTab === tab.id && styles.tabButtonActive]}
              onPress={() => setSalesManagerTab(tab.id)}
            >
              <Text style={[styles.tabText, salesManagerTab === tab.id && styles.tabTextActive]}>
                {tab.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Кабинет менеджера продаж</Text>
          <Text style={styles.cardTitle}>
            {salesManagerProfile.fullName || defaultSalesManagerProfile.fullName}
          </Text>
          <Text style={styles.sectionText}>
            {salesManagerProfile.phone || defaultSalesManagerProfile.phone}
          </Text>
          <Text style={styles.sectionText}>
            Город: {displayProfileField(salesManagerProfile.cityName, "Не указан")}
          </Text>
          <View style={styles.profileTileGrid}>
            <View style={styles.profileTile}>
              <Text style={styles.profileTileLabel}>Специалистов</Text>
              <Text style={styles.profileTileValue}>{String(salesSummary.specialists)}</Text>
            </View>
            <View style={styles.profileTile}>
              <Text style={styles.profileTileLabel}>Категорий</Text>
              <Text style={styles.profileTileValue}>{String(salesSummary.categories)}</Text>
            </View>
            <View style={styles.profileTile}>
              <Text style={styles.profileTileLabel}>Ожидают одобрения</Text>
              <Text style={styles.profileTileValue}>{String(pendingSpecialists.length)}</Text>
            </View>
            <View style={styles.profileTile}>
              <Text style={styles.profileTileLabel}>Подтверждены</Text>
              <Text style={styles.profileTileValue}>{String(approvedSpecialists.length)}</Text>
            </View>
          </View>
          <View style={styles.specialistActionRow}>
            <Pressable
              style={[styles.primaryButton, styles.specialistActionButton]}
              onPress={() => {
                if (!authToken) {
                  setNotice(setNoticeState, "danger", "Сессия истекла. Войдите снова.");
                  return;
                }
                void loadSalesManagerState(authToken)
                  .then(() => setNotice(setNoticeState, "info", "Данные менеджера обновлены."))
                  .catch((error) =>
                    setNotice(
                      setNoticeState,
                      "danger",
                      getHumanReadableError(error, "Не удалось обновить кабинет менеджера."),
                    ),
                  );
              }}
            >
              <Text style={styles.primaryButtonText}>Обновить данные</Text>
            </Pressable>
          </View>
        </View>

        {salesManagerTab === "overview" ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Ключевые задачи менеджера</Text>
            <Text style={styles.sectionText}>
              1. Вести whitelist специалистов и категории для входа.
            </Text>
            <Text style={styles.sectionText}>
              2. Подтверждать специалистов и контролировать тестовый период.
            </Text>
            <Text style={styles.sectionText}>
              3. Передавать сложные заявки в QC/маршрутизацию через рабочие разделы.
            </Text>
            {pendingSpecialists.length > 0 ? (
              <View style={styles.stackSm}>
                <Text style={styles.cardTitle}>Нужна проверка</Text>
                {pendingSpecialists.slice(0, 3).map((specialist) => (
                  <View key={specialist.specialistId} style={styles.listCard}>
                    <Text style={styles.cardTitle}>{specialist.fullName}</Text>
                    <Text style={styles.sectionText}>{specialist.phone}</Text>
                    <Text style={styles.sectionText}>
                      {displayProfileField(specialist.cityName, "Город не указан")}
                    </Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.sectionText}>
                Все специалисты уже подтверждены, ожидающих в очереди нет.
              </Text>
            )}
          </View>
        ) : null}

        {salesManagerTab === "specialists" ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Специалисты</Text>
            <Text style={styles.sectionText}>
              Подтверждение влияет на участие специалиста в маршрутизации.
            </Text>
            {visibleSpecialists.length === 0 ? (
              <Text style={styles.sectionText}>Список специалистов пока пуст.</Text>
            ) : (
              <View style={styles.stackSm}>
                {visibleSpecialists.map((specialist) => (
                  <View key={specialist.specialistId} style={styles.listCard}>
                    <Text style={styles.cardTitle}>{specialist.fullName}</Text>
                    <Text style={styles.sectionText}>{specialist.phone}</Text>
                    <Text style={styles.sectionText}>
                      {displayProfileField(specialist.cityName, "Город не указан")}
                    </Text>
                    <Text style={styles.sectionText}>
                      Статус: {specialist.isApproved ? "Подтвержден" : "Ожидает подтверждения"}
                    </Text>
                    <Text style={styles.sectionText}>
                      Категории:{" "}
                      {specialist.categories.length > 0
                        ? specialist.categories.map((item) => item.categoryName).join(", ")
                        : "Не назначены"}
                    </Text>
                    <Pressable
                      style={styles.inlineButton}
                      disabled={salesManagerBusyId === specialist.specialistId}
                      onPress={() => {
                        void handleToggleSpecialistApproval(specialist);
                      }}
                    >
                      <Text style={styles.inlineButtonText}>
                        {salesManagerBusyId === specialist.specialistId
                          ? "Сохраняем..."
                          : specialist.isApproved
                            ? "Снять подтверждение"
                            : "Подтвердить специалиста"}
                      </Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
          </View>
        ) : null}

        {salesManagerTab === "workspace" ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Пайплайн и рабочие разделы</Text>
            <Text style={styles.sectionText}>
              Здесь быстрые переходы в full web workspace менеджера (Control Room).
            </Text>
            <View style={styles.stackSm}>
              <Pressable
                style={styles.primaryButton}
                onPress={() => {
                  void openControlRoomWorkspace("/management");
                }}
              >
                <Text style={styles.primaryButtonText}>Открыть Management</Text>
              </Pressable>
              <Pressable
                style={styles.secondaryButton}
                onPress={() => {
                  void openControlRoomWorkspace("/routing");
                }}
              >
                <Text style={styles.secondaryButtonText}>Открыть Маршрутизацию</Text>
              </Pressable>
              <Pressable
                style={styles.secondaryButton}
                onPress={() => {
                  void openControlRoomWorkspace("/audit");
                }}
              >
                <Text style={styles.secondaryButtonText}>Открыть Audit / QC</Text>
              </Pressable>
              <Pressable
                style={styles.secondaryButton}
                onPress={() => {
                  void openControlRoomWorkspace("/analytics");
                }}
              >
                <Text style={styles.secondaryButtonText}>Открыть Аналитику</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={[
          styles.screen,
          { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 28 },
        ]}
      >
        <View
          style={[
            styles.notice,
            notice.tone === "success"
              ? styles.noticeSuccess
              : notice.tone === "danger"
                ? styles.noticeDanger
                : null,
          ]}
        >
          <Text style={styles.noticeText}>{notice.text}</Text>
        </View>

        {isSessionRestoring ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Восстановление сессии</Text>
            <Text style={styles.sectionText}>Проверяем сохранённый вход...</Text>
          </View>
        ) : null}

        {!isSessionRestoring && !authenticatedRole ? renderAuth() : null}
        {!isSessionRestoring && authenticatedRole === "client" ? renderClient() : null}
        {!isSessionRestoring && authenticatedRole === "specialist" ? renderSpecialist() : null}
        {!isSessionRestoring && authenticatedRole === "sales_manager" ? renderSalesManager() : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  screen: {
    paddingHorizontal: 14,
    gap: 14,
  },
  notice: {
    borderRadius: radius.card,
    padding: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  noticeSuccess: {
    backgroundColor: colors.success,
    borderColor: colors.successLine,
  },
  noticeDanger: {
    backgroundColor: colors.coral,
    borderColor: colors.coralLine,
  },
  noticeText: {
    color: colors.ink,
    fontSize: 14,
    lineHeight: 20,
  },
  heroCard: {
    backgroundColor: colors.accent,
  },
  heroEyebrow: {
    color: "#e9f9ff",
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  heroTitle: {
    color: "#ffffff",
    fontSize: 24,
    lineHeight: 30,
    fontWeight: "700",
  },
  heroDescription: {
    color: "#effbff",
    fontSize: 14,
    lineHeight: 20,
  },
  card: {
    borderRadius: radius.card,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    gap: 10,
    ...shadow,
  },
  listCard: {
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.blueLine,
    backgroundColor: colors.card,
    padding: 14,
    gap: 8,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "700",
  },
  cardTitle: {
    color: colors.ink,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "700",
  },
  sectionText: {
    color: colors.mutedInk,
    fontSize: 14,
    lineHeight: 20,
  },
  segmentRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  segmentButton: {
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  segmentButtonActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  segmentText: {
    color: colors.ink,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },
  segmentTextActive: {
    color: "#ffffff",
  },
  tabRow: {
    flexDirection: "row",
    gap: 8,
    borderRadius: radius.control,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 4,
  },
  tabButton: {
    flex: 1,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: "transparent",
    backgroundColor: "transparent",
    paddingHorizontal: 10,
    paddingVertical: 9,
    alignItems: "center",
  },
  tabButtonActive: {
    backgroundColor: colors.card,
    borderColor: colors.accent,
  },
  tabText: {
    color: colors.mutedInk,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },
  tabTextActive: {
    color: colors.ink,
  },
  specialistTabRow: {
    flexDirection: "row",
    gap: 6,
    borderRadius: radius.control,
    backgroundColor: "#edf3ff",
    borderWidth: 1,
    borderColor: colors.line,
    padding: 4,
  },
  specialistTabButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: "transparent",
    backgroundColor: "transparent",
    paddingHorizontal: 8,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  specialistTabButtonActive: {
    backgroundColor: colors.card,
    borderColor: colors.accent,
  },
  specialistTabText: {
    color: colors.mutedInk,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },
  specialistTabTextActive: {
    color: colors.ink,
    fontWeight: "700",
  },
  input: {
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.ink,
    fontSize: 14,
    lineHeight: 20,
  },
  inputTall: {
    minHeight: 110,
    textAlignVertical: "top",
  },
  primaryButton: {
    borderRadius: radius.control,
    backgroundColor: colors.accent,
    paddingVertical: 14,
    alignItems: "center",
  },
  primaryButtonText: {
    color: "#ffffff",
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
  },
  secondaryButton: {
    borderRadius: radius.control,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 12,
    alignItems: "center",
  },
  secondaryButtonText: {
    color: colors.ink,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
  },
  specialistActionRow: {
    flexDirection: "row",
    gap: 8,
  },
  specialistActionButton: {
    flex: 1,
  },
  specialistRefusalSection: {
    marginTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 10,
    gap: 8,
  },
  specialistRefusalInput: {
    minHeight: 88,
    textAlignVertical: "top",
    borderColor: "#f4cccc",
    backgroundColor: "#fff9f9",
  },
  destructiveButtonSoft: {
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: "#e67c73",
    backgroundColor: "#fff5f5",
    paddingVertical: 13,
    alignItems: "center",
  },
  destructiveButtonSoftText: {
    color: "#b42318",
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
  },
  inlineButton: {
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.blueLine,
    backgroundColor: "#ffffff",
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignSelf: "flex-start",
  },
  inlineButtonText: {
    color: colors.ink,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },
  helperText: {
    color: colors.mutedInk,
    fontSize: 13,
    lineHeight: 18,
  },
  profileCompactContainer: {
    width: "100%",
    maxWidth: 380,
    alignSelf: "center",
    gap: 12,
  },
  profileHeroCard: {
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    padding: 16,
    alignItems: "center",
    gap: 8,
    ...shadow,
  },
  profileAvatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#e9f2ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  profileAvatarText: {
    color: colors.accent,
    fontSize: 26,
    lineHeight: 30,
    fontWeight: "700",
  },
  profileHeaderLabel: {
    color: colors.mutedInk,
    fontSize: 12,
    lineHeight: 16,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  profileName: {
    color: colors.ink,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "700",
    textAlign: "center",
  },
  profilePhone: {
    color: colors.mutedInk,
    fontSize: 14,
    lineHeight: 20,
  },
  profileActionButton: {
    marginTop: 4,
    minWidth: 130,
    borderRadius: radius.control,
    backgroundColor: colors.accent,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  profileActionButtonWide: {
    width: "100%",
  },
  profileHeaderActions: {
    marginTop: 4,
    width: "100%",
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    flexWrap: "wrap",
  },
  profileSecondaryAction: {
    minWidth: 140,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "#f8fbff",
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  profileTileGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  profileTile: {
    width: "48%",
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    padding: 12,
    gap: 6,
  },
  profileTileFull: {
    width: "100%",
  },
  profileTileLabel: {
    color: colors.mutedInk,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
  },
  profileTileValue: {
    color: colors.ink,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
  },
  profileStatsCard: {
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    padding: 12,
    flexDirection: "row",
    alignItems: "stretch",
    gap: 12,
  },
  profileStatItem: {
    flex: 1,
    gap: 4,
  },
  profileStatDivider: {
    width: 1,
    backgroundColor: colors.line,
  },
  profileStatValue: {
    color: colors.accent,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "700",
  },
  profileEditCard: {
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "#f8fbff",
    padding: 12,
    gap: 10,
    width: "100%",
    alignSelf: "center",
  },
  specialistProfileSummaryCard: {
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "#f8fbff",
    padding: 12,
    gap: 4,
  },
  specialistProfileLabel: {
    color: colors.mutedInk,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
  },
  specialistProfileValue: {
    color: colors.ink,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "600",
  },
  chatSystemBlock: {
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.accentSoft,
    padding: 12,
    gap: 6,
  },
  chatSystemTitle: {
    color: colors.ink,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
  },
  chatHistory: {
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "#f8fbff",
    padding: 12,
    gap: 10,
  },
  chatBubbleRow: {
    flexDirection: "row",
  },
  chatBubbleRowLeft: {
    justifyContent: "flex-start",
  },
  chatBubbleRowRight: {
    justifyContent: "flex-end",
  },
  chatBubble: {
    maxWidth: "90%",
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  chatBubbleClient: {
    backgroundColor: "#e8f1ff",
    borderColor: "#c3d7fb",
  },
  chatBubbleSpecialist: {
    backgroundColor: "#ffffff",
    borderColor: colors.line,
  },
  chatBubbleSystem: {
    backgroundColor: "#f1f5f9",
    borderColor: "#d7dee8",
  },
  chatBubbleMeta: {
    color: colors.mutedInk,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "600",
  },
  chatBubbleText: {
    color: colors.ink,
    fontSize: 14,
    lineHeight: 19,
  },
  chatEmptyState: {
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "#ffffff",
    padding: 12,
    gap: 6,
  },
  chatComposer: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 10,
    gap: 8,
  },
  chatComposerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  chatComposerInput: {
    flex: 1,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
    color: colors.ink,
  },
  chatComposerButton: {
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: "center",
  },
  chatComposerButtonDisabled: {
    backgroundColor: "#eef2f7",
    borderColor: colors.line,
  },
  chatComposerButtonText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },
  chatComposerButtonTextActive: {
    color: colors.background,
  },
  chatComposerButtonTextInactive: {
    color: colors.mutedInk,
  },
  stackSm: {
    gap: 8,
  },
  stackLg: {
    gap: 14,
  },
});






