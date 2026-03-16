import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
} from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import {
  adminFranchiseePatchSchema,
  adminRoutingRulePatchSchema,
} from "./admin.schemas";
import { AdminService } from "./admin.service";

@Controller("admin")
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly auditService: AuditService,
  ) {}

  @Get("routing-rules")
  listRoutingRules() {
    return this.adminService.listRoutingRules();
  }

  @Patch("routing-rules/:ruleId")
  async updateRoutingRule(@Param("ruleId") ruleId: string, @Body() body: unknown) {
    const parsed = adminRoutingRulePatchSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ADMIN_ROUTING_RULE_PATCH_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    const updated = await this.adminService.updateRoutingRule(ruleId, parsed.data);
    await this.auditService.createLog({
      action: "admin.routing_rule.updated",
      entityType: "routing_rule",
      entityId: ruleId,
      metadata: parsed.data,
    });

    return updated;
  }

  @Get("franchisees")
  listFranchisees() {
    return this.adminService.listFranchisees();
  }

  @Patch("franchisees/:franchiseeId")
  async updateFranchisee(
    @Param("franchiseeId") franchiseeId: string,
    @Body() body: unknown,
  ) {
    const parsed = adminFranchiseePatchSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ADMIN_FRANCHISEE_PATCH_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    const updated = await this.adminService.updateFranchisee(franchiseeId, parsed.data);
    await this.auditService.createLog({
      action: "admin.franchisee.updated",
      entityType: "specialist",
      entityId: franchiseeId,
      metadata: parsed.data,
    });

    return updated;
  }
}
