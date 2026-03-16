export type AdminRoutingRule = {
  id: string;
  code:
    | "fair-queue"
    | "quota-share"
    | "broadcast-fastest"
    | "rating-priority"
    | "geo-priority"
    | "online-status-priority"
    | "low-score-review";
  name: string;
  description: string;
  active: boolean;
  weight: number;
  priorityOrder: number;
  appliesTo: "text" | "voice" | "both";
  threshold?: number;
};

export type AdminRoutingRulePatch = Partial<
  Pick<AdminRoutingRule, "active" | "weight" | "priorityOrder" | "threshold">
>;

export type AdminFranchisee = {
  id: string;
  name: string;
  regions: string[];
  services: string[];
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

export type AdminFranchiseePatch = Partial<
  Pick<AdminFranchisee, "active" | "loadPercent" | "slaMinutes">
>;
