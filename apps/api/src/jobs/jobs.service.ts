import {
  forwardRef,
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";

import { DatabaseService } from "../database/database.service";
import { NotificationsService } from "../notifications/notifications.service";
import { OrdersService } from "../orders/orders.service";
import { RedisService } from "../redis/redis.service";
import type { ScheduledJobPayload, ScheduledJobSummary } from "./jobs.types";

const JOBS_ZSET_KEY = "eco-service:jobs";
const JOB_PREFIX = "eco-service:job:";

@Injectable()
export class JobsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JobsService.name);
  private intervalRef: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly redisService: RedisService,
    private readonly databaseService: DatabaseService,
    private readonly notificationsService: NotificationsService,
    @Inject(forwardRef(() => OrdersService))
    private readonly ordersService: OrdersService,
  ) {}

  async onModuleInit() {
    try {
      await this.redisService.ping();
      this.intervalRef = setInterval(() => {
        void this.processDueJobs();
        void this.checkUnfulfilledOrders();
      }, 15000);
    } catch (error) {
      this.logger.warn(`Redis scheduler disabled: ${(error as Error).message}`);
    }
  }

  onModuleDestroy() {
    if (this.intervalRef) {
      clearInterval(this.intervalRef);
      this.intervalRef = null;
    }
  }

  async scheduleJob(payload: ScheduledJobPayload, runAt: Date): Promise<ScheduledJobSummary> {
    const client = await this.redisService.getClient();
    const id = randomUUID();
    const job: ScheduledJobSummary = {
      id,
      jobType: payload.jobType,
      runAt: runAt.toISOString(),
      payload,
    };

    await client.set(`${JOB_PREFIX}${id}`, JSON.stringify(job));
    await client.zAdd(JOBS_ZSET_KEY, [{ score: runAt.getTime(), value: id }]);

    return job;
  }

  async scheduleAssignmentTimeout(orderId: string, assignmentId: string, runAt: Date) {
    return this.scheduleJob(
      { jobType: "assignment_timeout", orderId, assignmentId },
      runAt,
    );
  }

  async scheduleOrderEscalation(orderId: string, runAt: Date) {
    return this.scheduleJob({ jobType: "order_escalation", orderId }, runAt);
  }

  async schedulePaymentReminder(
    specialistId: string,
    userId: string,
    amount: number,
    categoryLabel: string,
    runAt: Date,
  ) {
    return this.scheduleJob(
      {
        jobType: "payment_reminder",
        specialistId,
        userId,
        amount,
        categoryLabel,
      },
      runAt,
    );
  }

  async scheduleTestPeriodReminder(
    specialistId: string,
    userId: string,
    endsAt: string,
    runAt: Date,
  ) {
    return this.scheduleJob(
      {
        jobType: "test_period_reminder",
        specialistId,
        userId,
        endsAt,
      },
      runAt,
    );
  }

  async processDueJobs() {
    const client = await this.redisService.getClient();
    const now = Date.now();
    let jobIds: string[];

    try {
      jobIds = await client.zRangeByScore(JOBS_ZSET_KEY, 0, now);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown redis scheduler error";
      this.logger.warn(`Due jobs processing skipped: ${message}`);
      return {
        processedCount: 0,
        processedJobIds: [],
      };
    }

    const processed: string[] = [];

    for (const jobId of jobIds) {
      const raw = await client.get(`${JOB_PREFIX}${jobId}`);
      if (!raw) {
        await client.zRem(JOBS_ZSET_KEY, jobId);
        continue;
      }

      const job = JSON.parse(raw) as ScheduledJobSummary;
      await this.processJob(job);
      await client.del(`${JOB_PREFIX}${jobId}`);
      await client.zRem(JOBS_ZSET_KEY, jobId);
      processed.push(jobId);
    }

    return {
      processedCount: processed.length,
      processedJobIds: processed,
    };
  }

  async checkUnfulfilledOrders() {
    // ТЗ раздел 4.4.2 пункт 4 и раздел 8: неисполненные за 24 часа заявки фиксируются в административном контуре
    const result = await this.databaseService.query<{ id: string }>(
      `
        SELECT orders.id
        FROM orders
        WHERE orders.status = 'new'::order_status
          AND orders.created_at <= NOW() - INTERVAL '24 hours'
          AND EXISTS (
            SELECT 1
            FROM order_assignments
            WHERE order_assignments.order_id = orders.id
          )
          AND NOT EXISTS (
            SELECT 1
            FROM order_assignments
            WHERE order_assignments.order_id = orders.id
              AND order_assignments.status IN ('accepted', 'in_progress', 'completed')
          )
      `,
    );

    const updatedOrderIds: string[] = [];
    for (const row of result.rows) {
      await this.databaseService.query(
        `
          UPDATE orders
          SET
            status = 'refusal'::order_status,
            current_specialist_id = NULL,
            updated_at = NOW()
          WHERE id = $1
        `,
        [row.id],
      );

      await this.databaseService.query(
        `
          INSERT INTO order_messages (
            id,
            order_id,
            author_user_id,
            author_role,
            message_type,
            body
          ) VALUES ($1, $2, NULL, 'system'::author_role, 'system'::message_type, $3)
        `,
        [randomUUID(), row.id, "Не исполнена, по определенным причинам."],
      );

      updatedOrderIds.push(row.id);
    }

    return {
      processedCount: updatedOrderIds.length,
      orderIds: updatedOrderIds,
    };
  }

  private async processJob(job: ScheduledJobSummary) {
    switch (job.payload.jobType) {
      case "assignment_timeout":
        await this.processAssignmentTimeout(job.payload.orderId, job.payload.assignmentId);
        return;
      case "order_escalation":
        await this.processOrderEscalation(job.payload.orderId);
        return;
      case "payment_reminder":
        await this.notificationsService.createNotification({
          userId: job.payload.userId,
          notificationType: "payment_reminder",
          title: "Напоминание об оплате",
          body: `Сумма к оплате: ${job.payload.amount}. Категория: ${job.payload.categoryLabel}.`,
          deliveryChannel: "push",
        });
        return;
      case "test_period_reminder":
        await this.notificationsService.createNotification({
          userId: job.payload.userId,
          notificationType: "test_period_reminder",
          title: "Тестовый период завершается",
          body: `Тестовый период специалиста завершается ${job.payload.endsAt}.`,
          deliveryChannel: "push",
        });
        return;
    }
  }

  private async processAssignmentTimeout(orderId: string, assignmentId: string) {
    const assignment = await this.databaseService.query<{
      status: string;
      order_id: string;
    }>(
      `
        SELECT status, order_id
        FROM order_assignments
        WHERE id = $1 AND order_id = $2
        LIMIT 1
      `,
      [assignmentId, orderId],
    );

    if (assignment.rows[0]?.status !== "new") {
      return;
    }

    await this.databaseService.query(
      `
        UPDATE order_assignments
        SET
          status = 'missed'::assignment_status,
          missed_at = NOW()
        WHERE id = $1
      `,
      [assignmentId],
    );

    // ТЗ раздел 2.1.2 пункт 2: переназначение следующему кандидату
    await this.ordersService.assignToNextCandidate(orderId);
  }

  private async processOrderEscalation(orderId: string) {
    const orderResult = await this.databaseService.query<{
      client_id: string;
      status: string;
      source_channel: "site_whatsapp" | "direct_call" | "repeat_whatsapp" | "mobile_app";
    }>(
      `
        SELECT client_id, status, source_channel
        FROM orders
        WHERE id = $1
        LIMIT 1
      `,
      [orderId],
    );
    const order = orderResult.rows[0];
    if (!order || order.status !== "new" || order.source_channel === "direct_call") {
      return;
    }

    // ТЗ раздел 2.1.2 пункт 2: глобальная эскалация в QC через 15 минут
    await this.ordersService.escalateToQualityControl(orderId);
  }
}
