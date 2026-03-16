import "server-only";

import {
  getBackendReachability,
  getAnalyticsOverview,
  listQualityControlOrders,
  listRecentAuditLogs,
} from "@/lib/control-room-insights-backend";
import {
  initialSimulationInput,
  simulateLead,
} from "@/lib/lead-routing-logic";
import { getDashboardData } from "@/lib/lead-routing-store";

export async function getControlRoomPageData() {
  const [dashboard, analyticsResult, auditResult, qcResult, backendStatusResult] = await Promise.allSettled([
    getDashboardData(),
    getAnalyticsOverview(),
    listRecentAuditLogs(),
    listQualityControlOrders(),
    getBackendReachability(),
  ]);
  const dashboardValue =
    dashboard.status === "fulfilled" ? dashboard.value : await getDashboardData();
  const initialSimulation = simulateLead(
    initialSimulationInput,
    dashboardValue.franchisees,
    dashboardValue.routingRules,
  );

  return {
    dashboard: dashboardValue,
    analytics: analyticsResult.status === "fulfilled" ? analyticsResult.value : null,
    auditLogs: auditResult.status === "fulfilled" ? auditResult.value : [],
    qcOrders: qcResult.status === "fulfilled" ? qcResult.value : [],
    backendReachable:
      backendStatusResult.status === "fulfilled" ? backendStatusResult.value.reachable : false,
    initialForm: initialSimulationInput,
    initialSimulation,
  };
}
