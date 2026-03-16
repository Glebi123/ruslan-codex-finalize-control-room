import { Injectable } from "@nestjs/common";

import { DatabaseService } from "../database/database.service";
import type { AnalyticsOverview, AnalyticsRangeQuery } from "./analytics.types";

@Injectable()
export class AnalyticsService {
  constructor(private readonly databaseService: DatabaseService) {}

  async getOverview(query: AnalyticsRangeQuery): Promise<AnalyticsOverview> {
    const [clients, specialists, orders, channels, statuses, categories, specialistsPerformance, timeseries] =
      await Promise.all([
        this.loadClientMetrics(query),
        this.loadSpecialistMetrics(query),
        this.loadOrderMetrics(query),
        this.loadChannelBreakdown(query),
        this.loadStatusBreakdown(query),
        this.loadCategoryBreakdown(query),
        this.loadSpecialistPerformance(query),
        this.loadTimeseries(query),
      ]);

    return {
      filters: {
        dateFrom: query.dateFrom ?? null,
        dateTo: query.dateTo ?? null,
        cityId: query.cityId ?? null,
        categoryId: query.categoryId ?? null,
        specialistId: query.specialistId ?? null,
        interval: query.interval ?? "day",
      },
      clients,
      specialists,
      orders,
      channels,
      statuses,
      categories,
      specialistsPerformance,
      timeseries,
    };
  }

  private async loadClientMetrics(query: AnalyticsRangeQuery) {
    const totalClientsResult = await this.databaseService.query<{ total: string | number }>(
      `SELECT COUNT(*) AS total FROM users WHERE role = 'client'::user_role`,
    );

    const newClientParams: unknown[] = [];
    const newClientConditions = [`role = 'client'::user_role`];
    if (query.dateFrom) {
      newClientParams.push(query.dateFrom);
      newClientConditions.push(`created_at >= $${newClientParams.length}::timestamptz`);
    }
    if (query.dateTo) {
      newClientParams.push(query.dateTo);
      newClientConditions.push(`created_at <= $${newClientParams.length}::timestamptz`);
    }
    if (query.cityId) {
      newClientParams.push(query.cityId);
      newClientConditions.push(`city_id = $${newClientParams.length}`);
    }

    const newClientsResult = await this.databaseService.query<{ total: string | number }>(
      `
        SELECT COUNT(*) AS total
        FROM users
        WHERE ${newClientConditions.join(" AND ")}
      `,
      newClientParams,
    );

    const repeatFilter = this.buildOrderFilter(query, "orders", true);
    const repeatClientsResult = await this.databaseService.query<{ total: string | number }>(
      `
        SELECT COUNT(*) AS total
        FROM (
          SELECT orders.client_id
          FROM orders
          ${repeatFilter.whereClause}
          GROUP BY orders.client_id
          HAVING COUNT(*) > 1
        ) AS repeated_clients
      `,
      repeatFilter.params,
    );

    const averageCheckFilter = this.buildOrderFilter(query, "orders", true, [
      `orders.status = 'completed'::order_status`,
    ]);
    const averageCheckResult = await this.databaseService.query<{ average_check: string | number | null }>(
      `
        SELECT COALESCE(AVG(order_totals.order_total), 0) AS average_check
        FROM (
          SELECT
            orders.id,
            COALESCE(SUM(order_completion_items.price_amount), 0) AS order_total
          FROM orders
          LEFT JOIN order_completion_items ON order_completion_items.order_id = orders.id
          ${averageCheckFilter.whereClause}
          GROUP BY orders.id
        ) AS order_totals
      `,
      averageCheckFilter.params,
    );

    const bonusParams: unknown[] = [];
    const bonusConditions = [`bonus_operations.operation_type = 'accrual'::bonus_operation_type`];
    if (query.dateFrom) {
      bonusParams.push(query.dateFrom);
      bonusConditions.push(`bonus_operations.created_at >= $${bonusParams.length}::timestamptz`);
    }
    if (query.dateTo) {
      bonusParams.push(query.dateTo);
      bonusConditions.push(`bonus_operations.created_at <= $${bonusParams.length}::timestamptz`);
    }
    if (query.cityId) {
      bonusParams.push(query.cityId);
      bonusConditions.push(`users.city_id = $${bonusParams.length}`);
    }

    const bonusAccrualResult = await this.databaseService.query<{ total: string | number | null }>(
      `
        SELECT COALESCE(SUM(bonus_operations.amount), 0) AS total
        FROM bonus_operations
        INNER JOIN users ON users.id = bonus_operations.user_id
        WHERE ${bonusConditions.join(" AND ")}
      `,
      bonusParams,
    );

    return {
      total: Number(totalClientsResult.rows[0]?.total ?? 0),
      newInRange: Number(newClientsResult.rows[0]?.total ?? 0),
      repeatInRange: Number(repeatClientsResult.rows[0]?.total ?? 0),
      averageCheck: Number(averageCheckResult.rows[0]?.average_check ?? 0),
      bonusAccrualAmount: Number(bonusAccrualResult.rows[0]?.total ?? 0),
    };
  }

  private async loadSpecialistMetrics(query: AnalyticsRangeQuery) {
    const totalResult = await this.databaseService.query<{
      total: string | number;
      approved: string | number;
      average_rating: string | number | null;
    }>(
      `
        SELECT
          COUNT(*) AS total,
          COUNT(*) FILTER (WHERE is_approved = TRUE) AS approved,
          COALESCE(AVG(rating), 0) AS average_rating
        FROM specialists
      `,
    );

    const assignmentFilter = this.buildAssignmentFilter(query, "order_assignments");
    const activeResult = await this.databaseService.query<{ total: string | number }>(
      `
        SELECT COUNT(DISTINCT order_assignments.specialist_id) AS total
        FROM order_assignments
        INNER JOIN orders ON orders.id = order_assignments.order_id
        ${assignmentFilter.whereClause}
      `,
      assignmentFilter.params,
    );

    const responseFilter = this.buildAssignmentFilter(query, "order_assignments", [
      `order_assignments.accepted_at IS NOT NULL`,
    ]);
    const responseResult = await this.databaseService.query<{ avg_minutes: string | number | null }>(
      `
        SELECT COALESCE(
          AVG(EXTRACT(EPOCH FROM (order_assignments.accepted_at - order_assignments.assigned_at)) / 60.0),
          0
        ) AS avg_minutes
        FROM order_assignments
        INNER JOIN orders ON orders.id = order_assignments.order_id
        ${responseFilter.whereClause}
      `,
      responseFilter.params,
    );

    return {
      total: Number(totalResult.rows[0]?.total ?? 0),
      approved: Number(totalResult.rows[0]?.approved ?? 0),
      activeInRange: Number(activeResult.rows[0]?.total ?? 0),
      averageRating: Number(totalResult.rows[0]?.average_rating ?? 0),
      averageResponseMinutes: Number(responseResult.rows[0]?.avg_minutes ?? 0),
    };
  }

  private async loadOrderMetrics(query: AnalyticsRangeQuery) {
    const filter = this.buildOrderFilter(query, "orders", true);
    const result = await this.databaseService.query<{
      total: string | number;
      completed: string | number;
      canceled: string | number;
      missed: string | number;
      refusal: string | number;
      revenue: string | number | null;
    }>(
      `
        SELECT
          COUNT(DISTINCT orders.id) AS total,
          COUNT(DISTINCT orders.id) FILTER (WHERE orders.status = 'completed'::order_status) AS completed,
          COUNT(DISTINCT orders.id) FILTER (WHERE orders.status = 'canceled'::order_status) AS canceled,
          COUNT(DISTINCT orders.id) FILTER (WHERE orders.status = 'missed'::order_status) AS missed,
          COUNT(DISTINCT orders.id) FILTER (WHERE orders.status = 'refusal'::order_status) AS refusal,
          COALESCE(SUM(order_completion_items.price_amount), 0) AS revenue
        FROM orders
        LEFT JOIN order_completion_items ON order_completion_items.order_id = orders.id
        ${filter.whereClause}
      `,
      filter.params,
    );

    return {
      totalInRange: Number(result.rows[0]?.total ?? 0),
      completed: Number(result.rows[0]?.completed ?? 0),
      canceled: Number(result.rows[0]?.canceled ?? 0),
      missed: Number(result.rows[0]?.missed ?? 0),
      refusal: Number(result.rows[0]?.refusal ?? 0),
      revenueAmount: Number(result.rows[0]?.revenue ?? 0),
    };
  }

  private async loadChannelBreakdown(query: AnalyticsRangeQuery) {
    const filter = this.buildOrderFilter(query, "orders", true);
    const result = await this.databaseService.query<{
      source_channel: AnalyticsOverview["channels"][number]["sourceChannel"];
      orders_count: string | number;
    }>(
      `
        SELECT orders.source_channel, COUNT(*) AS orders_count
        FROM orders
        ${filter.whereClause}
        GROUP BY orders.source_channel
        ORDER BY orders_count DESC, orders.source_channel ASC
      `,
      filter.params,
    );

    return result.rows.map((row) => ({
      sourceChannel: row.source_channel,
      ordersCount: Number(row.orders_count),
    }));
  }

  private async loadStatusBreakdown(query: AnalyticsRangeQuery) {
    const filter = this.buildOrderFilter(query, "orders", true);
    const result = await this.databaseService.query<{
      status: AnalyticsOverview["statuses"][number]["status"];
      orders_count: string | number;
    }>(
      `
        SELECT orders.status, COUNT(*) AS orders_count
        FROM orders
        ${filter.whereClause}
        GROUP BY orders.status
        ORDER BY orders_count DESC, orders.status ASC
      `,
      filter.params,
    );

    return result.rows.map((row) => ({
      status: row.status,
      ordersCount: Number(row.orders_count),
    }));
  }

  private async loadCategoryBreakdown(query: AnalyticsRangeQuery) {
    const filter = this.buildOrderFilter(query, "orders", true);
    const result = await this.databaseService.query<{
      category_id: string;
      category_name: string;
      orders_count: string | number;
      completed_orders: string | number;
      revenue_amount: string | number | null;
    }>(
      `
        SELECT
          categories.id AS category_id,
          categories.name AS category_name,
          COUNT(DISTINCT orders.id) AS orders_count,
          COUNT(DISTINCT orders.id) FILTER (WHERE orders.status = 'completed'::order_status) AS completed_orders,
          COALESCE(SUM(order_completion_items.price_amount), 0) AS revenue_amount
        FROM orders
        INNER JOIN categories ON categories.id = orders.category_id
        LEFT JOIN order_completion_items ON order_completion_items.order_id = orders.id
        ${filter.whereClause}
        GROUP BY categories.id, categories.name
        ORDER BY orders_count DESC, categories.name ASC
      `,
      filter.params,
    );

    return result.rows.map((row) => ({
      categoryId: row.category_id,
      categoryName: row.category_name,
      ordersCount: Number(row.orders_count),
      completedOrders: Number(row.completed_orders),
      revenueAmount: Number(row.revenue_amount ?? 0),
    }));
  }

  private async loadSpecialistPerformance(query: AnalyticsRangeQuery) {
    const filter = this.buildAssignmentFilter(query, "order_assignments");
    const result = await this.databaseService.query<{
      specialist_id: string;
      full_name: string;
      assigned_count: string | number;
      accepted_count: string | number;
      completed_count: string | number;
      missed_count: string | number;
      refusal_count: string | number;
      rating: string | number;
      revenue_amount: string | number | null;
    }>(
      `
        SELECT
          specialists.id AS specialist_id,
          users.full_name,
          COUNT(DISTINCT order_assignments.id) AS assigned_count,
          COUNT(DISTINCT order_assignments.id) FILTER (
            WHERE order_assignments.status IN ('accepted', 'in_progress', 'completed')
          ) AS accepted_count,
          COUNT(DISTINCT order_assignments.id) FILTER (WHERE order_assignments.status = 'completed') AS completed_count,
          COUNT(DISTINCT order_assignments.id) FILTER (WHERE order_assignments.status = 'missed') AS missed_count,
          COUNT(DISTINCT order_assignments.id) FILTER (WHERE order_assignments.status = 'refusal') AS refusal_count,
          specialists.rating,
          COALESCE(SUM(order_completion_items.price_amount), 0) AS revenue_amount
        FROM order_assignments
        INNER JOIN orders ON orders.id = order_assignments.order_id
        INNER JOIN specialists ON specialists.id = order_assignments.specialist_id
        INNER JOIN users ON users.id = specialists.user_id
        LEFT JOIN order_completion_items ON order_completion_items.order_id = orders.id
        ${filter.whereClause}
        GROUP BY specialists.id, users.full_name, specialists.rating
        ORDER BY completed_count DESC, accepted_count DESC, users.full_name ASC
      `,
      filter.params,
    );

    return result.rows.map((row) => ({
      specialistId: row.specialist_id,
      fullName: row.full_name,
      assignedCount: Number(row.assigned_count),
      acceptedCount: Number(row.accepted_count),
      completedCount: Number(row.completed_count),
      missedCount: Number(row.missed_count),
      refusalCount: Number(row.refusal_count),
      rating: Number(row.rating),
      revenueAmount: Number(row.revenue_amount ?? 0),
    }));
  }

  private async loadTimeseries(query: AnalyticsRangeQuery) {
    const filter = this.buildOrderFilter(query, "orders", true);
    const bucketExpr =
      (query.interval ?? "day") === "week"
        ? `DATE_TRUNC('week', orders.created_at)`
        : `DATE_TRUNC('day', orders.created_at)`;
    const result = await this.databaseService.query<{
      bucket: Date;
      orders_count: string | number;
      completed_count: string | number;
      revenue_amount: string | number | null;
    }>(
      `
        SELECT
          ${bucketExpr} AS bucket,
          COUNT(DISTINCT orders.id) AS orders_count,
          COUNT(DISTINCT orders.id) FILTER (WHERE orders.status = 'completed'::order_status) AS completed_count,
          COALESCE(SUM(order_completion_items.price_amount), 0) AS revenue_amount
        FROM orders
        LEFT JOIN order_completion_items ON order_completion_items.order_id = orders.id
        ${filter.whereClause}
        GROUP BY bucket
        ORDER BY bucket ASC
      `,
      filter.params,
    );

    return result.rows.map((row) => ({
      bucket: row.bucket.toISOString(),
      ordersCount: Number(row.orders_count),
      completedCount: Number(row.completed_count),
      revenueAmount: Number(row.revenue_amount ?? 0),
    }));
  }

  private buildOrderFilter(
    query: AnalyticsRangeQuery,
    tableAlias: string,
    applyDateRange: boolean,
    extraConditions: string[] = [],
  ) {
    const params: unknown[] = [];
    const conditions = [...extraConditions];

    if (applyDateRange && query.dateFrom) {
      params.push(query.dateFrom);
      conditions.push(`${tableAlias}.created_at >= $${params.length}::timestamptz`);
    }

    if (applyDateRange && query.dateTo) {
      params.push(query.dateTo);
      conditions.push(`${tableAlias}.created_at <= $${params.length}::timestamptz`);
    }

    if (query.cityId) {
      params.push(query.cityId);
      conditions.push(`${tableAlias}.city_id = $${params.length}`);
    }

    if (query.categoryId) {
      params.push(query.categoryId);
      conditions.push(`${tableAlias}.category_id = $${params.length}`);
    }

    if (query.specialistId) {
      params.push(query.specialistId);
      conditions.push(`
        EXISTS (
          SELECT 1
          FROM order_assignments AS assignment_filter
          WHERE assignment_filter.order_id = ${tableAlias}.id
            AND assignment_filter.specialist_id = $${params.length}
        )
      `);
    }

    return {
      whereClause: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "",
      params,
    };
  }

  private buildAssignmentFilter(
    query: AnalyticsRangeQuery,
    tableAlias: string,
    extraConditions: string[] = [],
  ) {
    const params: unknown[] = [];
    const conditions = [...extraConditions];

    if (query.dateFrom) {
      params.push(query.dateFrom);
      conditions.push(`${tableAlias}.assigned_at >= $${params.length}::timestamptz`);
    }

    if (query.dateTo) {
      params.push(query.dateTo);
      conditions.push(`${tableAlias}.assigned_at <= $${params.length}::timestamptz`);
    }

    if (query.categoryId) {
      params.push(query.categoryId);
      conditions.push(`orders.category_id = $${params.length}`);
    }

    if (query.cityId) {
      params.push(query.cityId);
      conditions.push(`orders.city_id = $${params.length}`);
    }

    if (query.specialistId) {
      params.push(query.specialistId);
      conditions.push(`${tableAlias}.specialist_id = $${params.length}`);
    }

    return {
      whereClause: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "",
      params,
    };
  }
}
