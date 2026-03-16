import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";

import { DatabaseService } from "../database/database.service";
import type {
  AuditLogListQuery,
  AuditLogSummary,
  CreateAuditLogRequest,
} from "./audit.types";

@Injectable()
export class AuditService {
  constructor(private readonly databaseService: DatabaseService) {}

  async createLog(input: CreateAuditLogRequest): Promise<AuditLogSummary> {
    const auditLogId = randomUUID();

    await this.databaseService.query(
      `
        INSERT INTO audit_logs (
          id,
          actor_user_id,
          actor_role,
          action,
          entity_type,
          entity_id,
          metadata_json
        ) VALUES ($1, $2, $3::author_role, $4, $5, $6, $7::jsonb)
      `,
      [
        auditLogId,
        input.actorUserId ?? null,
        input.actorRole ?? null,
        input.action,
        input.entityType,
        input.entityId,
        JSON.stringify(input.metadata ?? {}),
      ],
    );

    return this.getLog(auditLogId);
  }

  async listLogs(query: AuditLogListQuery): Promise<AuditLogSummary[]> {
    const params: unknown[] = [];
    const conditions: string[] = [];

    if (query.actorUserId) {
      params.push(query.actorUserId);
      conditions.push(`actor_user_id = $${params.length}`);
    }

    if (query.actorRole) {
      params.push(query.actorRole);
      conditions.push(`actor_role = $${params.length}::author_role`);
    }

    if (query.action) {
      params.push(query.action);
      conditions.push(`action = $${params.length}`);
    }

    if (query.entityType) {
      params.push(query.entityType);
      conditions.push(`entity_type = $${params.length}`);
    }

    if (query.entityId) {
      params.push(query.entityId);
      conditions.push(`entity_id = $${params.length}`);
    }

    params.push(query.limit ?? 100);
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const result = await this.databaseService.query<AuditLogRow>(
      `
        SELECT
          id,
          actor_user_id,
          actor_role,
          action,
          entity_type,
          entity_id,
          metadata_json,
          created_at
        FROM audit_logs
        ${whereClause}
        ORDER BY created_at DESC
        LIMIT $${params.length}
      `,
      params,
    );

    return result.rows.map((row) => this.mapRow(row));
  }

  async getLog(auditLogId: string): Promise<AuditLogSummary> {
    const result = await this.databaseService.query<AuditLogRow>(
      `
        SELECT
          id,
          actor_user_id,
          actor_role,
          action,
          entity_type,
          entity_id,
          metadata_json,
          created_at
        FROM audit_logs
        WHERE id = $1
        LIMIT 1
      `,
      [auditLogId],
    );

    return this.mapRow(result.rows[0]);
  }

  private mapRow(row: AuditLogRow): AuditLogSummary {
    return {
      id: row.id,
      actorUserId: row.actor_user_id,
      actorRole: row.actor_role,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      metadata: row.metadata_json ?? {},
      createdAt: row.created_at.toISOString(),
    };
  }
}

type AuditLogRow = {
  id: string;
  actor_user_id: string | null;
  actor_role: AuditLogSummary["actorRole"];
  action: string;
  entity_type: string;
  entity_id: string;
  metadata_json: Record<string, unknown> | null;
  created_at: Date;
};
