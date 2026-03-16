import { evaluateRoutingViaBackend } from "@/lib/eco-service-backend";
import {
  getControlRoomDataMode,
  getFranchisees,
  getRoutingRules,
  simulateLeadWithCurrentState,
} from "@/lib/lead-routing-store";
import {
  createApiErrorResponse,
  validateLeadSimulationInput,
} from "@/lib/lead-routing-validation";

export async function POST(request: Request) {
  try {
    const mode = getControlRoomDataMode();
    const payload = await request.json();
    const validation = validateLeadSimulationInput(payload);

    if (!validation.success) {
      return createApiErrorResponse(validation);
    }

    const localSimulation = await simulateLeadWithCurrentState(validation.data);

    try {
      const [franchisees, routingRules] = await Promise.all([
        getFranchisees(),
        getRoutingRules(),
      ]);
      const backendEvaluation = await evaluateRoutingViaBackend(
        validation.data,
        franchisees,
        routingRules,
      );
      const matchedFranchisee =
        franchisees.find((item) => item.id === backendEvaluation.recommendedSpecialistId) ?? null;

      return Response.json({
        ...localSimulation,
        matchedFranchisee,
        route: matchedFranchisee?.name ?? localSimulation.route,
        nextStep: matchedFranchisee
          ? `Отправить специалисту ${matchedFranchisee.name}`
          : localSimulation.nextStep,
        acceptanceTimeoutLabel: `${backendEvaluation.slaPolicy.assignmentResponseTimeoutSeconds} сек`,
        escalationLabel:
          backendEvaluation.slaPolicy.escalationTarget === "call_center"
            ? "Эскалация в call center"
            : backendEvaluation.slaPolicy.escalationTarget === "quality_control"
              ? "Эскалация в контроль качества"
              : localSimulation.escalationLabel,
      });
    } catch {
      return Response.json({
        ...localSimulation,
        routeNote:
          mode === "backend-only"
            ? "Backend-симуляция недоступна, показан безопасный локальный расчет."
            : localSimulation.routeNote,
      });
    }
  } catch {
    return createApiErrorResponse({
      success: false,
      code: "invalid_simulation_payload",
      message: "Не удалось пересчитать маршрутизацию.",
    });
  }
}
