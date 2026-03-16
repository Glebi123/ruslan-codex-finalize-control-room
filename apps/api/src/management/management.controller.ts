import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";

import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import type { RequestWithUser } from "../auth/request-with-user";
import { JobsService } from "../jobs/jobs.service";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import {
  qualityControlCancelSchema,
  qualityControlReassignSchema,
  qualityControlReturnSchema,
  specialistApprovalPatchSchema,
  specialistDocumentCreateSchema,
  specialistDocumentUploadSchema,
  specialistPaymentCreateSchema,
  specialistWhitelistCreateSchema,
} from "./management.schemas";
import { ManagementService } from "./management.service";

@Controller("management")
@UseGuards(JwtAuthGuard, RolesGuard)
export class ManagementController {
  constructor(
    private readonly managementService: ManagementService,
    private readonly jobsService: JobsService,
  ) {}

  @Roles("admin", "sales_manager")
  @Get("cities")
  listCities() {
    return this.managementService.listCities();
  }

  @Roles("admin", "sales_manager")
  @Get("specialists")
  listSpecialists() {
    return this.managementService.listSpecialists();
  }

  @Roles("admin", "sales_manager")
  @Get("specialist-whitelist")
  listSpecialistWhitelist() {
    return this.managementService.listSpecialistWhitelist();
  }

  @Roles("admin", "sales_manager")
  @Post("specialist-whitelist")
  async createSpecialistWhitelistEntry(
    @Body() body: unknown,
    @Req() request: RequestWithUser,
  ) {
    const parsed = specialistWhitelistCreateSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "SPECIALIST_WHITELIST_CREATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.managementService.createSpecialistWhitelistEntry(
      request.user?.sub ?? "",
      request.user?.role === "admin" || request.user?.role === "sales_manager"
        ? request.user.role
        : null,
      parsed.data,
    );
  }

  @Roles("admin", "sales_manager")
  @Patch("specialist-whitelist/:entryId/deactivate")
  deactivateSpecialistWhitelistEntry(
    @Param("entryId") entryId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.managementService.deactivateSpecialistWhitelistEntry(
      entryId,
      request.user?.sub ?? null,
      request.user?.role === "admin" || request.user?.role === "sales_manager"
        ? request.user.role
        : null,
    );
  }

  @Roles("admin", "sales_manager")
  @Get("specialists/:specialistId")
  getSpecialist(@Param("specialistId") specialistId: string) {
    return this.managementService.getSpecialist(specialistId);
  }

  @Roles("admin", "sales_manager")
  @Patch("specialists/:specialistId/approval")
  async updateSpecialistApproval(
    @Param("specialistId") specialistId: string,
    @Body() body: unknown,
    @Req() request: RequestWithUser,
  ) {
    const parsed = specialistApprovalPatchSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "SPECIALIST_APPROVAL_PATCH_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    const updated = await this.managementService.updateSpecialistApproval(
      specialistId,
      parsed.data,
      request.user?.sub ?? null,
      request.user?.role === "admin" || request.user?.role === "sales_manager"
        ? request.user.role
        : null,
    );
    if (updated.isOnTestPeriod && updated.testPeriodEndAt) {
      await this.jobsService.scheduleTestPeriodReminder(
        specialistId,
        updated.userId,
        updated.testPeriodEndAt,
        new Date(new Date(updated.testPeriodEndAt).getTime() - 2 * 24 * 60 * 60 * 1000),
      );
    }

    return updated;
  }

  @Roles("admin", "sales_manager")
  @Get("specialists/:specialistId/documents")
  listSpecialistDocuments(@Param("specialistId") specialistId: string) {
    return this.managementService.listSpecialistDocuments(specialistId);
  }

  @Roles("admin", "sales_manager")
  @Post("specialists/:specialistId/documents")
  async createSpecialistDocument(
    @Param("specialistId") specialistId: string,
    @Body() body: unknown,
    @Req() request: RequestWithUser,
  ) {
    const parsed = specialistDocumentCreateSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "SPECIALIST_DOCUMENT_CREATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.managementService.createSpecialistDocument(
      specialistId,
      request.user?.sub ?? "",
      request.user?.role === "admin" || request.user?.role === "sales_manager"
        ? request.user.role
        : null,
      parsed.data,
    );
  }

  @Roles("admin", "sales_manager")
  @Post("specialists/:specialistId/documents/upload")
  async uploadSpecialistDocument(
    @Param("specialistId") specialistId: string,
    @Body() body: unknown,
    @Req() request: RequestWithUser,
  ) {
    const parsed = specialistDocumentUploadSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "SPECIALIST_DOCUMENT_UPLOAD_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.managementService.uploadSpecialistDocument(
      specialistId,
      request.user?.sub ?? "",
      request.user?.role === "admin" || request.user?.role === "sales_manager"
        ? request.user.role
        : null,
      parsed.data,
    );
  }

  @Roles("admin", "sales_manager")
  @Get("specialists/:specialistId/documents/:documentId/download")
  getSpecialistDocumentDownload(
    @Param("specialistId") specialistId: string,
    @Param("documentId") documentId: string,
  ) {
    return this.managementService.getSpecialistDocumentDownload(specialistId, documentId);
  }

  @Roles("admin", "sales_manager")
  @Get("specialists/:specialistId/payments")
  listSpecialistPayments(@Param("specialistId") specialistId: string) {
    return this.managementService.listSpecialistPayments(specialistId);
  }

  @Roles("admin", "sales_manager")
  @Post("specialists/:specialistId/payments")
  async createSpecialistPayment(
    @Param("specialistId") specialistId: string,
    @Body() body: unknown,
    @Req() request: RequestWithUser,
  ) {
    const parsed = specialistPaymentCreateSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "SPECIALIST_PAYMENT_CREATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.managementService.createSpecialistPayment(
      specialistId,
      request.user?.sub ?? "",
      request.user?.role === "admin" || request.user?.role === "sales_manager"
        ? request.user.role
        : null,
      parsed.data,
    );
  }

  @Roles("quality_control", "admin")
  @Get("quality-control/orders")
  listQualityControlOrders() {
    return this.managementService.listQualityControlOrders();
  }

  @Roles("quality_control", "admin")
  @Post("quality-control/orders/:orderId/return-to-queue")
  async returnQualityControlOrderToQueue(
    @Param("orderId") orderId: string,
    @Body() body: unknown,
    @Req() request: RequestWithUser,
  ) {
    const parsed = qualityControlReturnSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "QUALITY_CONTROL_RETURN_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.managementService.returnQualityControlOrderToQueue(
      orderId,
      request.user?.sub ?? null,
      request.user?.role === "quality_control" || request.user?.role === "admin"
        ? request.user.role
        : null,
      parsed.data,
    );
  }

  @Roles("quality_control", "admin")
  @Post("quality-control/orders/:orderId/cancel")
  async cancelQualityControlOrder(
    @Param("orderId") orderId: string,
    @Body() body: unknown,
    @Req() request: RequestWithUser,
  ) {
    const parsed = qualityControlCancelSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "QUALITY_CONTROL_CANCEL_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.managementService.cancelQualityControlOrder(
      orderId,
      request.user?.sub ?? null,
      request.user?.role === "quality_control" || request.user?.role === "admin"
        ? request.user.role
        : null,
      parsed.data,
    );
  }

  @Roles("quality_control", "admin")
  @Post("quality-control/orders/:orderId/reassign")
  async reassignQualityControlOrder(
    @Param("orderId") orderId: string,
    @Body() body: unknown,
    @Req() request: RequestWithUser,
  ) {
    const parsed = qualityControlReassignSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "QUALITY_CONTROL_REASSIGN_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.managementService.reassignQualityControlOrder(
      orderId,
      request.user?.sub ?? null,
      request.user?.role === "quality_control" || request.user?.role === "admin"
        ? request.user.role
        : null,
      parsed.data,
    );
  }
}
