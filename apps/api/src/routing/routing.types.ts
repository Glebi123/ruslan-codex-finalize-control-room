export type IntakeChannel =
  | "site_whatsapp"
  | "direct_call"
  | "repeat_whatsapp"
  | "mobile_app";

export type RoutingStrategyCode =
  | "queue"
  | "quota_share"
  | "fastest_response"
  | "rating"
  | "geolocation"
  | "recent_online";

export type RoutingRuleInput = {
  strategyCode: RoutingStrategyCode;
  priorityOrder: number;
  weight: number;
  isActive: boolean;
};

export type RoutingCandidateInput = {
  specialistId: string;
  displayName: string;
  categoryIds: string[];
  cityId: string;
  rating: number;
  distanceKm: number | null;
  lastSeenMinutes: number | null;
  acceptedOrdersCount: number;
  acceptedCallsCount: number;
  targetLeadSharePercent: number;
  targetCallSharePercent: number;
  actualLeadSharePercent: number;
  actualCallSharePercent: number;
  lastResponseSeconds: number | null;
  isApproved: boolean;
  isOnlineRecently: boolean;
};

export type RoutingRequest = {
  channel: IntakeChannel;
  categoryId: string;
  cityId: string;
  orderId?: string;
  clientId?: string;
  latitude?: number | null;
  longitude?: number | null;
  candidates?: RoutingCandidateInput[];
  rules?: RoutingRuleInput[];
};

export type RankedCandidate = {
  specialistId: string;
  displayName: string;
  finalScore: number;
  scoreBreakdown: Array<{
    strategyCode: RoutingStrategyCode;
    value: number;
    detail: string;
  }>;
};

export type SlaPolicy = {
  assignmentType: "sequential" | "broadcast";
  assignmentResponseTimeoutSeconds: number;
  globalEscalationTimeoutSeconds: number | null;
  escalationTarget: "quality_control" | "call_center" | null;
  missedAttemptsBeforeEscalation: number | null;
};

export type RoutingEvaluation = {
  channel: IntakeChannel;
  categoryId: string;
  slaPolicy: SlaPolicy;
  eligibleCandidates: number;
  rankedCandidates: RankedCandidate[];
  recommendedSpecialistId: string | null;
};
