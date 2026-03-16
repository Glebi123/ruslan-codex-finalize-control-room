import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Body,
  Req,
  UseGuards,
} from "@nestjs/common";

import { AuthService } from "./auth.service";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { JwtService } from "./jwt.service";
import type { RequestWithUser } from "./request-with-user";
import { Roles } from "./roles.decorator";
import { RolesGuard } from "./roles.guard";
import { RealtimeLogger } from "../common/realtime-logger";
import {
  smsOtpRequestSchema,
  smsOtpVerifySchema,
  sessionLoginRequestSchema,
  specialistPasswordLoginSchema,
  specialistPasswordSetupSchema,
  whatsappOtpRequestSchema,
  whatsappOtpVerifySchema,
} from "./auth.schemas";

@Controller()
export class AuthController {
  constructor(
    private readonly jwtService: JwtService,
    private readonly authService: AuthService,
  ) {}

  createSession(@Body() body: unknown) {
    const parsed = sessionLoginRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "AUTH_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.jwtService.issueTokens(parsed.data);
  }

  @Post("auth/session")
  createSessionPrimary(@Body() body: unknown) {
    const session = this.createSession(body);
    RealtimeLogger.authEvent("session.created", {
      role: session.user.role,
      userId: session.user.sub,
      phone: RealtimeLogger.normalizePhone(session.user.phone),
    });
    return session;
  }

  @Post("auth/whatsapp/request-code")
  async requestWhatsappCode(@Body() body: unknown) {
    const parsed = whatsappOtpRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "AUTH_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    const result = await this.authService.requestWhatsappCode(parsed.data);
    RealtimeLogger.authEvent("whatsapp.code_requested", {
      role: parsed.data.role,
      phone: RealtimeLogger.normalizePhone(parsed.data.phone),
      deliveryChannel: result.deliveryChannel,
    });

    return result;
  }

  @Post("auth/sms/request-code")
  requestSmsCode(@Body() body: unknown) {
    const parsed = smsOtpRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "AUTH_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.authService.requestSmsCode(parsed.data);
  }

  @Post("auth/whatsapp/verify-code")
  async verifyWhatsappCode(@Body() body: unknown) {
    const parsed = whatsappOtpVerifySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "AUTH_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    const session = await this.authService.verifyWhatsappCode(parsed.data);
    RealtimeLogger.authEvent("whatsapp.code_verified", {
      role: parsed.data.role,
      userId: session.user.sub,
      phone: RealtimeLogger.normalizePhone(parsed.data.phone),
    });

    return session;
  }

  @Post("auth/sms/verify-code")
  verifySmsCode(@Body() body: unknown) {
    const parsed = smsOtpVerifySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "AUTH_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.authService.verifyWhatsappCode(parsed.data);
  }

  @Post("auth/specialist/set-password")
  setSpecialistPassword(@Body() body: unknown) {
    const parsed = specialistPasswordSetupSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "AUTH_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.authService.setSpecialistPassword(parsed.data);
  }

  @Post("auth/specialist/login")
  async loginSpecialistWithPassword(@Body() body: unknown) {
    const parsed = specialistPasswordLoginSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "AUTH_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    const session = await this.authService.loginSpecialistWithPassword(parsed.data);
    RealtimeLogger.authEvent("specialist.password_login", {
      userId: session.user.sub,
      phone: RealtimeLogger.normalizePhone(parsed.data.phone),
    });

    return session;
  }

  @UseGuards(JwtAuthGuard)
  @Get("auth/me")
  me(@Req() request: RequestWithUser) {
    return request.user;
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("admin", "sales_manager")
  @Get("auth/management-scope")
  managementScope(@Req() request: RequestWithUser) {
    return {
      scope: "management",
      role: request.user?.role ?? null,
    };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("quality_control")
  @Get("auth/qc-scope")
  qualityControlScope(@Req() request: RequestWithUser) {
    return {
      scope: "quality_control",
      role: request.user?.role ?? null,
    };
  }
}
