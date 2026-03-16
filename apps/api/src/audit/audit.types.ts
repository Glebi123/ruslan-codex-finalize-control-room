export type AuditActorRole =
  | "system"
  | "client"
  | "specialist"
  | "sales_manager"
  | "admin"
  | "quality_control";

export type CreateAuditLogRequest = {
  actorUserId?: string | null;
  actorRole?: AuditActorRole | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
};

export type AuditLogSummary = {
  id: string;
  actorUserId: string | null;
  actorRole: AuditActorRole | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type AuditLogListQuery = {
  actorUserId?: string;
  actorRole?: AuditActorRole;
  action?: string;
  entityType?: string;
  entityId?: string;
  limit?: number;
};
