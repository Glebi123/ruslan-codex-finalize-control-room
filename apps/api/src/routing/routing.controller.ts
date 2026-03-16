import { BadRequestException, Body, Controller, Post } from "@nestjs/common";

import { routingRequestSchema } from "./routing.schemas";
import { RoutingService } from "./routing.service";
import { RealtimeLogger } from "../common/realtime-logger";

@Controller()
export class RoutingController {
  constructor(private readonly routingService: RoutingService) {}

  @Post("routing/evaluate")
  async evaluate(@Body() body: unknown) {
    const parsed = routingRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ROUTING_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    const result = await this.routingService.evaluate(parsed.data);
    RealtimeLogger.qualificationEvent("routing.evaluated", {
      channel: parsed.data.channel,
      categoryId: parsed.data.categoryId,
      cityId: parsed.data.cityId,
      recommendedSpecialistId: result.recommendedSpecialistId,
      eligibleCandidates: result.eligibleCandidates,
    });

    return result;
  }
}
