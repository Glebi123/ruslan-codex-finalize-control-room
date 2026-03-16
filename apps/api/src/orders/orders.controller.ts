import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";

import {
  createOrderAttachmentRequestSchema,
  createOrderRequestSchema,
  createOrderMessageRequestSchema,
  createOrderReviewRequestSchema,
  createAssignmentRequestSchema,
  completeAssignmentRequestSchema,
  cancelOrderRequestSchema,
  orderIntakeRequestSchema,
  orderListQuerySchema,
  refusalAssignmentRequestSchema,
  reassignAssignmentRequestSchema,
  updateOrderRequestSchema,
} from "./orders.schemas";
import { OrdersService } from "./orders.service";
import { RealtimeLogger } from "../common/realtime-logger";

@Controller()
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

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
  async updateOrder(
    @Param("orderId") orderId: string,
    @Body() body: unknown,
  ) {
    const parsed = updateOrderRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ORDER_UPDATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.ordersService.updateOrder(orderId, parsed.data);
  }

  @Post("orders/:orderId/cancel")
  async cancelOrder(
    @Param("orderId") orderId: string,
    @Body() body: unknown,
  ) {
    const parsed = cancelOrderRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ORDER_CANCEL_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.ordersService.cancelOrder(orderId, parsed.data);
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

  @Get("orders/:orderId")
  async getOrder(@Param("orderId") orderId: string) {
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
  async getOrderAttachmentDownload(
    @Param("orderId") orderId: string,
    @Param("attachmentId") attachmentId: string,
  ) {
    return this.ordersService.getOrderAttachmentDownload(orderId, attachmentId);
  }

  @Get("orders/:orderId/messages")
  async listOrderMessages(@Param("orderId") orderId: string) {
    return this.ordersService.listOrderMessages(orderId);
  }

  @Post("orders/:orderId/messages")
  async createOrderMessage(
    @Param("orderId") orderId: string,
    @Body() body: unknown,
  ) {
    const parsed = createOrderMessageRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ORDER_MESSAGE_CREATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.ordersService.createOrderMessage(orderId, parsed.data);
  }

  @Get("orders/:orderId/calls")
  async listOrderCalls(@Param("orderId") orderId: string) {
    return this.ordersService.listOrderCalls(orderId);
  }

  @Get("orders/:orderId/review")
  async getOrderReview(@Param("orderId") orderId: string) {
    return this.ordersService.getOrderReview(orderId);
  }

  @Post("orders/:orderId/review")
  async createOrderReview(
    @Param("orderId") orderId: string,
    @Body() body: unknown,
  ) {
    const parsed = createOrderReviewRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ORDER_REVIEW_CREATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.ordersService.createOrderReview(orderId, parsed.data);
  }

  @Get("orders/:orderId/assignments")
  async listAssignments(@Param("orderId") orderId: string) {
    return this.ordersService.listAssignments(orderId);
  }

  @Post("orders/:orderId/assignments")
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
  async acceptAssignment(
    @Param("orderId") orderId: string,
    @Param("assignmentId") assignmentId: string,
  ) {
    return this.ordersService.acceptAssignment(orderId, assignmentId);
  }

  @Post("orders/:orderId/assignments/:assignmentId/reject")
  async rejectAssignment(
    @Param("orderId") orderId: string,
    @Param("assignmentId") assignmentId: string,
    @Body() body: unknown,
  ) {
    const parsed = reassignAssignmentRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ASSIGNMENT_REJECT_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.ordersService.rejectAssignment(orderId, assignmentId, parsed.data);
  }

  @Post("orders/:orderId/assignments/:assignmentId/missed")
  async markAssignmentMissed(
    @Param("orderId") orderId: string,
    @Param("assignmentId") assignmentId: string,
    @Body() body: unknown,
  ) {
    const parsed = reassignAssignmentRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ASSIGNMENT_MISSED_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.ordersService.markAssignmentMissed(orderId, assignmentId, parsed.data);
  }

  @Post("orders/:orderId/assignments/:assignmentId/start")
  async startAssignment(
    @Param("orderId") orderId: string,
    @Param("assignmentId") assignmentId: string,
  ) {
    return this.ordersService.startAssignment(orderId, assignmentId);
  }

  @Post("orders/:orderId/assignments/:assignmentId/refusal")
  async refusalAssignment(
    @Param("orderId") orderId: string,
    @Param("assignmentId") assignmentId: string,
    @Body() body: unknown,
  ) {
    const parsed = refusalAssignmentRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ASSIGNMENT_REFUSAL_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.ordersService.refuseAssignment(orderId, assignmentId, parsed.data);
  }

  @Post("orders/:orderId/assignments/:assignmentId/complete")
  async completeAssignment(
    @Param("orderId") orderId: string,
    @Param("assignmentId") assignmentId: string,
    @Body() body: unknown,
  ) {
    const parsed = completeAssignmentRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ASSIGNMENT_COMPLETE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.ordersService.completeAssignment(orderId, assignmentId, parsed.data);
  }
}
