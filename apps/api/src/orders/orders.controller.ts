import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import type { RequestWithUser } from "../auth/request-with-user";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";

import {
  aiEstimateRequestSchema,
  createOrderAttachmentRequestSchema,
  createOrderRequestSchema,
  createOrderMessageRequestSchema,
  createOrderReviewRequestSchema,
  createAssignmentRequestSchema,
  completeAssignmentRequestSchema,
  cancelOrderRequestSchema,
  orderIntakeRequestSchema,
  orderListQuerySchema,
  orderPageQuerySchema,
  refusalAssignmentRequestSchema,
  reassignAssignmentRequestSchema,
  updateOrderRequestSchema,
} from "./orders.schemas";
import { OrdersService } from "./orders.service";
import { VoiceMessagesService } from "./voice-messages.service";
import { AiService } from "../integrations/ai/ai.service";
import { RealtimeLogger } from "../common/realtime-logger";

@Controller()
export class OrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly voiceMessagesService: VoiceMessagesService,
    private readonly aiService: AiService,
  ) {}

  @Post("orders/ai-estimate")
  async aiEstimate(@Body() body: unknown) {
    const parsed = aiEstimateRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "AI_ESTIMATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    const result = await this.aiService.estimateOrder(parsed.data);
    RealtimeLogger.intakeEvent("ai_estimate.completed", {
      query: parsed.data.query,
      categorySlug: result.categorySlug,
      priceFrom: result.priceFrom,
      priceTo: result.priceTo,
    });
    return result;
  }

  @Post("orders/intake-preview")
  createPreview(@Body() body: unknown) {
    const parsed = orderIntakeRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ORDER_INTAKE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    const preview = this.ordersService.createIntakePreview(parsed.data);
    RealtimeLogger.intakeEvent("preview.created", {
      clientId: parsed.data.clientId,
      categoryId: parsed.data.categoryId,
      cityId: parsed.data.cityId,
      channel: parsed.data.channel,
    });
    return preview;
  }

  @Post("orders")
  async createOrder(@Body() body: unknown) {
    const parsed = createOrderRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ORDER_CREATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    const order = await this.ordersService.createOrder(parsed.data);
    RealtimeLogger.orderEvent("created", {
      orderId: order.id,
      clientId: order.clientId,
      categoryId: order.categoryId,
      sourceChannel: order.sourceChannel,
      status: order.status,
    });
    return order;
  }

  @Patch("orders/:orderId")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("client", "sales_manager", "admin", "quality_control")
  async updateOrder(
    @Param("orderId") orderId: string,
    @Body() body: unknown,
    @Req() request: RequestWithUser,
  ) {
    const parsed = updateOrderRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ORDER_UPDATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.ordersService.updateOrder(orderId, {
      ...parsed.data,
      actorUserId: request.user?.sub,
      actorRole: request.user?.role,
    });
  }

  @Delete("orders/:orderId")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("sales_manager", "admin", "quality_control")
  async deleteOrder(
    @Param("orderId") orderId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.ordersService.deleteOrder(orderId, {
      actorUserId: request.user?.sub,
      actorRole: request.user?.role,
    });
  }

  @Post("orders/:orderId/cancel")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("client", "specialist", "sales_manager", "admin", "quality_control")
  async cancelOrder(
    @Param("orderId") orderId: string,
    @Body() body: unknown,
    @Req() request: RequestWithUser,
  ) {
    const parsed = cancelOrderRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ORDER_CANCEL_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.ordersService.cancelOrder(orderId, {
      ...parsed.data,
      initiatorRole: request.user?.role ?? parsed.data.initiatorRole,
      initiatorUserId: request.user?.sub ?? parsed.data.initiatorUserId,
    });
  }

  @Get("orders")
  async listOrders(@Query() query: Record<string, unknown>) {
    const parsed = orderListQuerySchema.safeParse(query);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ORDER_LIST_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.ordersService.listOrders(parsed.data);
  }

  @Get("orders/paginated")
  async listOrdersPaginated(@Query() query: Record<string, unknown>) {
    const parsed = orderPageQuerySchema.safeParse(query);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ORDER_PAGE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.ordersService.listOrdersPaginated(parsed.data);
  }

  @Get("orders/:orderId")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("client", "specialist", "sales_manager", "admin", "quality_control")
  async getOrder(
    @Param("orderId") orderId: string,
    @Req() request: RequestWithUser,
  ) {
    await this.ordersService.assertOrderAccess(
      orderId,
      request.user?.sub ?? "",
      request.user?.role ?? "client",
    );
    return this.ordersService.getOrderById(orderId);
  }

  @Get("orders/:orderId/documents")
  async listOrderDocuments(@Param("orderId") orderId: string) {
    return this.ordersService.listOrderDocuments(orderId);
  }

  @Get("orders/:orderId/documents/:documentId/download")
  async getOrderDocumentDownload(
    @Param("orderId") orderId: string,
    @Param("documentId") documentId: string,
  ) {
    return this.ordersService.getOrderDocumentDownload(orderId, documentId);
  }

  @Get("orders/:orderId/attachments")
  async listOrderAttachments(@Param("orderId") orderId: string) {
    return this.ordersService.listOrderAttachments(orderId);
  }

  @Post("orders/:orderId/attachments")
  async createOrderAttachment(
    @Param("orderId") orderId: string,
    @Body() body: unknown,
  ) {
    const parsed = createOrderAttachmentRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ORDER_ATTACHMENT_CREATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.ordersService.createOrderAttachment(orderId, parsed.data);
  }

  @Get("orders/:orderId/attachments/:attachmentId/download")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("client", "specialist", "sales_manager", "admin", "quality_control")
  async getOrderAttachmentDownload(
    @Param("orderId") orderId: string,
    @Param("attachmentId") attachmentId: string,
    @Req() request: RequestWithUser,
  ) {
    await this.ordersService.assertOrderAccess(
      orderId,
      request.user?.sub ?? "",
      request.user?.role ?? "client",
    );
    return this.ordersService.getOrderAttachmentDownload(orderId, attachmentId);
  }

  @Get("orders/:orderId/messages")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("client", "specialist", "sales_manager", "admin", "quality_control")
  async listOrderMessages(
    @Param("orderId") orderId: string,
    @Req() request: RequestWithUser,
  ) {
    await this.ordersService.assertChatAccess(
      orderId,
      request.user?.sub ?? "",
      request.user?.role ?? "client",
    );
    return this.ordersService.listOrderMessages(orderId);
  }

  @Post("orders/:orderId/messages")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("client", "specialist", "sales_manager", "admin", "quality_control")
  async createOrderMessage(
    @Param("orderId") orderId: string,
    @Body() body: unknown,
    @Req() request: RequestWithUser,
  ) {
    const parsed = createOrderMessageRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ORDER_MESSAGE_CREATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    await this.ordersService.assertChatAccess(
      orderId,
      request.user?.sub ?? "",
      request.user?.role ?? "client",
    );

    // authorUserId must be a real UUID FK into users. Internal SSR uses a
    // synthetic id ("__internal__") — drop it and keep NULL instead.
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const rawSub = request.user?.sub;
    const validUserId =
      typeof rawSub === "string" && UUID_RE.test(rawSub) ? rawSub : null;
    return this.ordersService.createOrderMessage(orderId, {
      ...parsed.data,
      authorUserId: validUserId ?? parsed.data.authorUserId,
      authorRole: request.user?.role ?? parsed.data.authorRole,
    });
  }

  @Post("orders/:orderId/messages/voice")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("client", "specialist", "sales_manager", "admin", "quality_control")
  @UseInterceptors(FileInterceptor('audio'))
  async uploadVoiceMessage(
    @Param("orderId") orderId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body("durationSeconds") durationSeconds: string,
    @Req() request: RequestWithUser,
  ) {
    await this.ordersService.assertChatAccess(
      orderId,
      request.user?.sub ?? "",
      request.user?.role ?? "client",
    );

    if (!file) {
      throw new BadRequestException("Audio file is required");
    }

    // Validate file size (max 10 MB)
    const maxSize = 10 * 1024 * 1024;
    if (file.size > maxSize) {
      throw new BadRequestException("Audio file too large (max 10 MB)");
    }

    // Validate MIME type
    const allowedMimeTypes = [
      'audio/ogg',
      'audio/mpeg',
      'audio/mp4',
      'audio/webm',
      'audio/wav',
      'audio/3gpp',
      'audio/aac',
    ];
    if (!allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(`Unsupported audio format: ${file.mimetype}`);
    }

    const duration = parseInt(durationSeconds, 10);
    if (isNaN(duration) || duration <= 0 || duration > 300) {
      throw new BadRequestException("Duration must be between 1 and 300 seconds");
    }

    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const rawSub = request.user?.sub;
    const validUserId =
      typeof rawSub === "string" && UUID_RE.test(rawSub) ? rawSub : null;

    const voiceMessage = await this.voiceMessagesService.saveVoiceMessage({
      orderId,
      authorUserId: validUserId,
      authorRole: request.user?.role ?? "client",
      audioBuffer: file.buffer,
      mimeType: file.mimetype,
      durationSeconds: duration,
      direction: 'internal',
    });

    return {
      id: voiceMessage.id,
      audioUrl: await this.voiceMessagesService.getVoiceMessageAudioUrl(voiceMessage.id),
      audioDurationSeconds: voiceMessage.audioDurationSeconds,
      audioMimeType: voiceMessage.audioMimeType,
      createdAt: voiceMessage.createdAt,
    };
  }

  @Get("orders/:orderId/messages/:messageId/audio")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("client", "specialist", "sales_manager", "admin", "quality_control")
  async downloadVoiceMessage(
    @Param("orderId") orderId: string,
    @Param("messageId") messageId: string,
    @Req() request: RequestWithUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.ordersService.assertChatAccess(
      orderId,
      request.user?.sub ?? "",
      request.user?.role ?? "client",
    );

    const voiceMessage = await this.voiceMessagesService.getVoiceMessage(messageId);
    if (!voiceMessage || voiceMessage.orderId !== orderId) {
      throw new BadRequestException("Voice message not found");
    }

    const buffer = await this.voiceMessagesService.getVoiceMessageBuffer(messageId);

    response.set({
      'Content-Type': voiceMessage.audioMimeType,
      'Content-Length': buffer.length,
      'Content-Disposition': `inline; filename="voice-${messageId}.${this.getExtensionFromMimeType(voiceMessage.audioMimeType)}"`,
    });

    return new StreamableFile(buffer);
  }

  private getExtensionFromMimeType(mimeType: string): string {
    const map: Record<string, string> = {
      'audio/ogg': 'ogg',
      'audio/mpeg': 'mp3',
      'audio/mp4': 'm4a',
      'audio/webm': 'webm',
      'audio/wav': 'wav',
      'audio/3gpp': '3gp',
      'audio/aac': 'aac',
    };
    return map[mimeType] || 'ogg';
  }

  @Get("orders/:orderId/calls")
  async listOrderCalls(@Param("orderId") orderId: string) {
    return this.ordersService.listOrderCalls(orderId);
  }

  @Get("orders/:orderId/review")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("client", "specialist", "sales_manager", "admin", "quality_control")
  async getOrderReview(
    @Param("orderId") orderId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.ordersService.getOrderReview(
      orderId,
      request.user?.sub ?? "",
      request.user?.role ?? "client",
    );
  }

  @Post("orders/:orderId/review")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("client")
  async createOrderReview(
    @Param("orderId") orderId: string,
    @Body() body: unknown,
    @Req() request: RequestWithUser,
  ) {
    const parsed = createOrderReviewRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ORDER_REVIEW_CREATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.ordersService.createOrderReview(orderId, {
      ...parsed.data,
      clientId: request.user?.sub ?? parsed.data.clientId,
    });
  }

  @Get("orders/:orderId/assignments")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("client", "specialist", "sales_manager", "admin", "quality_control")
  async listAssignments(
    @Param("orderId") orderId: string,
    @Req() request: RequestWithUser,
  ) {
    await this.ordersService.assertOrderLifecycleAccess(
      orderId,
      request.user?.sub ?? "",
      request.user?.role ?? "client",
    );
    return this.ordersService.listAssignments(orderId);
  }

  @Post("orders/:orderId/assignments")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("sales_manager", "admin", "quality_control")
  async createAssignment(
    @Param("orderId") orderId: string,
    @Body() body: unknown,
  ) {
    const parsed = createAssignmentRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ASSIGNMENT_CREATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    const assignment = await this.ordersService.createAssignment(orderId, parsed.data);
    RealtimeLogger.orderEvent("assignment.created", {
      orderId,
      assignmentId: assignment.id,
      specialistId: assignment.specialistId,
      assignmentType: assignment.assignmentType,
      status: assignment.status,
    });
    return assignment;
  }

  @Post("orders/:orderId/assignments/:assignmentId/accept")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("specialist", "admin", "quality_control")
  async acceptAssignment(
    @Param("orderId") orderId: string,
    @Param("assignmentId") assignmentId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.ordersService.acceptAssignment(
      orderId,
      assignmentId,
      request.user?.sub ?? "",
      request.user?.role ?? "client",
    );
  }

  @Post("orders/:orderId/assignments/:assignmentId/reject")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("specialist", "admin", "quality_control")
  async rejectAssignment(
    @Param("orderId") orderId: string,
    @Param("assignmentId") assignmentId: string,
    @Body() body: unknown,
    @Req() request: RequestWithUser,
  ) {
    const parsed = reassignAssignmentRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ASSIGNMENT_REJECT_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.ordersService.rejectAssignment(
      orderId,
      assignmentId,
      parsed.data,
      request.user?.sub ?? "",
      request.user?.role ?? "client",
    );
  }

  @Post("orders/:orderId/assignments/:assignmentId/missed")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("specialist", "admin", "quality_control")
  async markAssignmentMissed(
    @Param("orderId") orderId: string,
    @Param("assignmentId") assignmentId: string,
    @Body() body: unknown,
    @Req() request: RequestWithUser,
  ) {
    const parsed = reassignAssignmentRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ASSIGNMENT_MISSED_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.ordersService.markAssignmentMissed(
      orderId,
      assignmentId,
      parsed.data,
      request.user?.sub ?? "",
      request.user?.role ?? "client",
    );
  }

  @Post("orders/:orderId/assignments/:assignmentId/start")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("specialist", "admin", "quality_control", "sales_manager")
  async startAssignment(
    @Param("orderId") orderId: string,
    @Param("assignmentId") assignmentId: string,
    @Req() request: RequestWithUser,
  ) {
    return this.ordersService.startAssignment(
      orderId,
      assignmentId,
      request.user?.sub ?? "",
      request.user?.role ?? "client",
    );
  }

  @Post("orders/:orderId/assignments/:assignmentId/refusal")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("specialist", "admin", "quality_control")
  async refusalAssignment(
    @Param("orderId") orderId: string,
    @Param("assignmentId") assignmentId: string,
    @Body() body: unknown,
    @Req() request: RequestWithUser,
  ) {
    const parsed = refusalAssignmentRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ASSIGNMENT_REFUSAL_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.ordersService.refuseAssignment(
      orderId,
      assignmentId,
      parsed.data,
      request.user?.sub ?? "",
      request.user?.role ?? "client",
    );
  }

  @Post("orders/:orderId/assignments/:assignmentId/complete")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("specialist", "admin", "quality_control")
  async completeAssignment(
    @Param("orderId") orderId: string,
    @Param("assignmentId") assignmentId: string,
    @Body() body: unknown,
    @Req() request: RequestWithUser,
  ) {
    const parsed = completeAssignmentRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ASSIGNMENT_COMPLETE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.ordersService.completeAssignment(
      orderId,
      assignmentId,
      parsed.data,
      request.user?.sub ?? "",
      request.user?.role ?? "client",
    );
  }
}
