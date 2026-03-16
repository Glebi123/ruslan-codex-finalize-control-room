export type Channel = "whatsapp" | "voice";
export type LeadEntryPoint = "site_cta" | "incoming_call" | "repeat_touchpoint";
export type ServiceType = "kitchen" | "design" | "architecture";
export type Budget = "small" | "medium" | "large";
export type Region = "ekb" | "tyumen" | "chelyabinsk";
export type LeadStatus = "AI completed" | "Need review" | "Queued" | "Capacity blocked";
export type LeadPriority = "high" | "medium" | "baseline";
export type RoutingRuleAppliesTo = "text" | "voice" | "both";
export type LeadContactMode = "whatsapp_bridge" | "masked_telephony";
export type RoutingRuleCode =
  | "fair-queue"
  | "quota-share"
  | "broadcast-fastest"
  | "rating-priority"
  | "geo-priority"
  | "online-status-priority"
  | "low-score-review"
  | "capacity-guard";

export type LeadSimulationInput = {
  clientName: string;
  channel: Channel;
  entryPoint: LeadEntryPoint;
  service: ServiceType;
  budget: Budget;
  region: Region;
  preferredVisitWindow: string;
  repeatClient: boolean;
  structuredReply: boolean;
  hasMeasurements: boolean;
  urgent: boolean;
  request: string;
};

export type Franchisee = {
  id: string;
  name: string;
  regions: Region[];
  services: ServiceType[];
  loadPercent: number;
  acceptedLeads: number;
  weeklyQuota: number;
  slaMinutes: number;
  expertise: string;
  rating: number;
  lastActiveMinutes: number;
  textSharePercent: number;
  voiceSharePercent: number;
  active: boolean;
};

export type RoutingRule = {
  id: string;
  code: RoutingRuleCode;
  name: string;
  description: string;
  active: boolean;
  weight: number;
  priorityOrder: number;
  appliesTo: RoutingRuleAppliesTo;
  threshold?: number;
};

export type Lead = {
  id: string;
  backendOrderId?: string;
  backendAssignmentId?: string;
  clientName: string;
  channel: Channel;
  entryPoint: LeadEntryPoint;
  service: ServiceType;
  budget: Budget;
  region: Region;
  brief: string;
  preferredVisitWindow: string;
  status: LeadStatus;
  priority: LeadPriority;
  aiScore: number;
  nextStep: string;
  assignedFranchiseeId: string | null;
  contactMode: LeadContactMode;
  maskedContactLabel: string;
  bridgeModeLabel: string;
  acceptanceTimeoutSeconds: number;
  escalationTimeoutSeconds: number;
  transcript: string;
  extractedAddress: string;
  extractedTask: string;
  extractedNotes: string;
  repeatClient: boolean;
  structuredReply: boolean;
  hasMeasurements: boolean;
  urgent: boolean;
  createdAt: string;
  reviewReason?: string;
};

export type LeadSimulationResult = {
  aiScore: number;
  priority: LeadPriority;
  handoffOwner: string;
  route: string;
  routeState: LeadStatus;
  routeNote: string;
  nextStep: string;
  matchedFranchisee: Franchisee | null;
  reasons: string[];
  routingModeLabel: string;
  acceptanceTimeoutLabel: string;
  escalationLabel: string;
  bridgeModeLabel: string;
  contactPolicyLabel: string;
  transcriptStateLabel: string;
  routingCascade: Array<{
    label: string;
    detail: string;
  }>;
  extractedFields: Array<{
    label: string;
    value: string;
  }>;
  leadCard: Array<{
    label: string;
    value: string;
  }>;
};

export type RoleCard = {
  title: string;
  detail: string;
};

export type ScenarioStep = {
  title: string;
  detail: string;
};

export type ScenarioCard = {
  title: string;
  detail: string;
};

export type SystemCard = {
  title: string;
  detail: string;
};

export type DashboardMetrics = {
  newLeads: number;
  autoQualificationRate: number;
  averageSlaMinutes: number;
  activeScenarios: number;
};

export type DashboardStatusCounts = Record<LeadStatus, number>;

export type DashboardData = {
  metrics: DashboardMetrics;
  statusCounts: DashboardStatusCounts;
  leads: Lead[];
  franchiseeAppPreview: {
    leadId: string;
    clientName: string;
    franchiseeName: string;
    handoffOwner: string;
    priority: LeadPriority;
    entryPoint: LeadEntryPoint;
    preferredVisitWindow: string;
    nextStep: string;
    status: LeadStatus;
    maskedContactLabel: string;
    bridgeModeLabel: string;
    acceptanceTimeoutLabel: string;
    escalationLabel: string;
    extractedFields: Array<{
      label: string;
      value: string;
    }>;
    checklist: string[];
    actions: ReadonlyArray<{
      code:
        | "accept"
        | "open_whatsapp_bridge"
        | "return_to_review"
        | "start_request"
        | "reject"
        | "call_via_ats";
      label: string;
    }>;
  } | null;
  routingRules: RoutingRule[];
  franchisees: Franchisee[];
  qaQueue: string[];
  roles: RoleCard[];
  scenarioSteps: ScenarioStep[];
  scenarioCards: ScenarioCard[];
  routingHighlights: SystemCard[];
  acceptanceCriteria: string[];
  collectedFields: string[];
  lastUpdatedAt: string;
};

export type LeadRoutingDatabase = {
  leads: Lead[];
  routingRules: RoutingRule[];
  franchisees: Franchisee[];
  meta: {
    lastLeadId: number;
    updatedAt: string;
  };
};

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    fieldErrors?: Record<string, string>;
  };
};
