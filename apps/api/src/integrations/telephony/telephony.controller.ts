import { BadRequestException, Body, Controller, Post } from "@nestjs/common";

import {
  completedCallWebhookSchema,
  createOrderFromCallSchema,
  maskedCallPreviewSchema,
  telephonyEscalationSchema,
} from "./telephony.schemas";
import { TelephonyService } from "./telephony.service";

@Controller("integrations/telephony")
export class TelephonyController {
  constructor(private readonly telephonyService: TelephonyService) {}

  @Post("escalation-preview")
  escalationPreview(@Body() body: unknown) {
    const parsed = telephonyEscalationSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "TELEPHONY_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.telephonyService.evaluateEscalation(parsed.data);
  }

  @Post("masked-call-preview")
  maskedCallPreview(@Body() body: unknown) {
    const parsed = maskedCallPreviewSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "TELEPHONY_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.telephonyService.createMaskedCallPreview(parsed.data);
  }

  @Post("create-order-from-call")
  createOrderFromCall(@Body() body: unknown) {
    const parsed = createOrderFromCallSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "TELEPHONY_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.telephonyService.createOrderFromCall(parsed.data);
  }

  @Post("webhook/call-completed")
  callCompletedWebhook(@Body() body: unknown) {
    const parsed = completedCallWebhookSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "TELEPHONY_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.telephonyService.handleCompletedCallWebhook(parsed.data);
  }
}
