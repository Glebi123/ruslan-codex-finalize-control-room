import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";

import { DatabaseService } from "../database/database.service";
import { MinioService } from "../storage/minio.service";
import { AuditService } from "../audit/audit.service";

export type VoiceMessageDirection = 'inbound' | 'outbound' | 'internal';

export type SaveVoiceMessageInput = {
  orderId: string;
  authorUserId: string | null;
  authorRole: 'client' | 'specialist' | 'sales_manager' | 'admin' | 'quality_control';
  audioBuffer: Buffer;
  mimeType: string;
  durationSeconds: number;
  transcription?: string;
  direction: VoiceMessageDirection;
};

export type VoiceMessageRecord = {
  id: string;
  orderId: string;
  authorUserId: string | null;
  authorRole: string;
  audioUrl: string;
  audioDurationSeconds: number;
  audioTranscription: string | null;
  audioMimeType: string;
  createdAt: Date;
};

@Injectable()
export class VoiceMessagesService {
  private readonly logger = new Logger(VoiceMessagesService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly minioService: MinioService,
    private readonly auditService: AuditService,
  ) {}

  async saveVoiceMessage(input: SaveVoiceMessageInput): Promise<VoiceMessageRecord> {
    const messageId = randomUUID();

    // Upload to MinIO
    const objectKey = await this.minioService.uploadVoiceMessage({
      orderId: input.orderId,
      messageId,
      buffer: input.audioBuffer,
      mimeType: input.mimeType,
      direction: input.direction,
    });

    // Save to database
    const result = await this.databaseService.query<VoiceMessageRecord>(
      `
        INSERT INTO order_messages (
          id,
          order_id,
          author_user_id,
          author_role,
          message_type,
          body,
          audio_url,
          audio_duration_seconds,
          audio_transcription,
          audio_mime_type,
          created_at
        ) VALUES (
          $1, $2, $3, $4, 'voice', $5, $6, $7, $8, $9, NOW()
        )
        RETURNING
          id,
          order_id AS "orderId",
          author_user_id AS "authorUserId",
          author_role AS "authorRole",
          audio_url AS "audioUrl",
          audio_duration_seconds AS "audioDurationSeconds",
          audio_transcription AS "audioTranscription",
          audio_mime_type AS "audioMimeType",
          created_at AS "createdAt"
      `,
      [
        messageId,
        input.orderId,
        input.authorUserId,
        input.authorRole,
        input.transcription || '[Голосовое сообщение]',
        objectKey,
        input.durationSeconds,
        input.transcription || null,
        input.mimeType,
      ],
    );

    const record = result.rows[0];

    // Audit log
    await this.auditService.createLog({
      actorUserId: input.authorUserId,
      actorRole: input.authorRole,
      action: 'voice_message.created',
      entityType: 'order',
      entityId: input.orderId,
      metadata: {
        messageId,
        direction: input.direction,
        durationSeconds: input.durationSeconds,
        mimeType: input.mimeType,
        hasTranscription: Boolean(input.transcription),
      },
    });

    this.logger.log(
      `Voice message saved: messageId=${messageId}, orderId=${input.orderId}, direction=${input.direction}, duration=${input.durationSeconds}s`,
    );

    return record;
  }

  async getVoiceMessage(messageId: string): Promise<VoiceMessageRecord | null> {
    const result = await this.databaseService.query<VoiceMessageRecord>(
      `
        SELECT
          id,
          order_id AS "orderId",
          author_user_id AS "authorUserId",
          author_role AS "authorRole",
          audio_url AS "audioUrl",
          audio_duration_seconds AS "audioDurationSeconds",
          audio_transcription AS "audioTranscription",
          audio_mime_type AS "audioMimeType",
          created_at AS "createdAt"
        FROM order_messages
        WHERE id = $1 AND message_type = 'voice'
        LIMIT 1
      `,
      [messageId],
    );

    return result.rows[0] || null;
  }

  async getVoiceMessageAudioUrl(messageId: string, expirySeconds = 900): Promise<string> {
    const message = await this.getVoiceMessage(messageId);
    if (!message) {
      throw new NotFoundException(`Voice message not found: ${messageId}`);
    }

    return this.minioService.getVoiceMessageSignedUrl(message.audioUrl, expirySeconds);
  }

  async getVoiceMessageBuffer(messageId: string): Promise<Buffer> {
    const message = await this.getVoiceMessage(messageId);
    if (!message) {
      throw new NotFoundException(`Voice message not found: ${messageId}`);
    }

    return this.minioService.getVoiceMessageBuffer(message.audioUrl);
  }

  async listVoiceMessages(orderId: string): Promise<VoiceMessageRecord[]> {
    const result = await this.databaseService.query<VoiceMessageRecord>(
      `
        SELECT
          id,
          order_id AS "orderId",
          author_user_id AS "authorUserId",
          author_role AS "authorRole",
          audio_url AS "audioUrl",
          audio_duration_seconds AS "audioDurationSeconds",
          audio_transcription AS "audioTranscription",
          audio_mime_type AS "audioMimeType",
          created_at AS "createdAt"
        FROM order_messages
        WHERE order_id = $1 AND message_type = 'voice'
        ORDER BY created_at ASC
      `,
      [orderId],
    );

    return result.rows;
  }

  async deleteVoiceMessage(messageId: string): Promise<void> {
    const message = await this.getVoiceMessage(messageId);
    if (!message) {
      throw new NotFoundException(`Voice message not found: ${messageId}`);
    }

    // Delete from MinIO
    await this.minioService.deleteVoiceMessage(message.audioUrl);

    // Delete from database
    await this.databaseService.query(
      `DELETE FROM order_messages WHERE id = $1`,
      [messageId],
    );

    this.logger.log(`Voice message deleted: messageId=${messageId}`);
  }
}
