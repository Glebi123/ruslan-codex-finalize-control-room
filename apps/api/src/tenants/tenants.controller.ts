import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from "@nestjs/common";

import {
  createTenantRequestSchema,
  tenantIdParamSchema,
  updateTenantRequestSchema,
} from "./tenants.schemas";
import { TenantsService } from "./tenants.service";

@Controller("tenants")
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Get()
  listTenants() {
    return this.tenantsService.listTenants();
  }

  @Get(":tenantId")
  getTenant(@Param("tenantId") tenantId: string) {
    const parsed = tenantIdParamSchema.safeParse(tenantId);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "TENANT_ID_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.tenantsService.getTenantById(tenantId);
  }

  @Post()
  createTenant(@Body() body: unknown) {
    const parsed = createTenantRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "TENANT_CREATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.tenantsService.createTenant(parsed.data);
  }

  @Patch(":tenantId")
  updateTenant(@Param("tenantId") tenantId: string, @Body() body: unknown) {
    const idParsed = tenantIdParamSchema.safeParse(tenantId);
    if (!idParsed.success) {
      throw new BadRequestException({
        code: "TENANT_ID_VALIDATION_ERROR",
        issues: idParsed.error.flatten(),
      });
    }

    const parsed = updateTenantRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "TENANT_UPDATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.tenantsService.updateTenant(tenantId, parsed.data);
  }

  @Delete(":tenantId")
  deactivateTenant(@Param("tenantId") tenantId: string) {
    const parsed = tenantIdParamSchema.safeParse(tenantId);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "TENANT_ID_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.tenantsService.deactivateTenant(tenantId);
  }
}
