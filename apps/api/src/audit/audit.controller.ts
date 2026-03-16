import {
  BadRequestException,
  Controller,
  Get,
  Query,
  UseGuards,
} from "@nestjs/common";

import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { auditLogListQuerySchema } from "./audit.schemas";
import { AuditService } from "./audit.service";

@Controller("audit-logs")
@UseGuards(JwtAuthGuard, RolesGuard)
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Roles("admin", "sales_manager", "quality_control")
  @Get()
  listLogs(@Query() query: Record<string, unknown>) {
    const parsed = auditLogListQuerySchema.safeParse(query);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "AUDIT_LOG_LIST_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.auditService.listLogs(parsed.data);
  }
}
