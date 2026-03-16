import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";

import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import type { RequestWithUser } from "../auth/request-with-user";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import {
  confirmClientPhoneChangeSchema,
  requestClientPhoneChangeSchema,
  updateClientProfileRequestSchema,
} from "./profile.schemas";
import { ProfileService } from "./profile.service";

@Controller("profile")
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  @Roles("client")
  @Get("client/me")
  getClientProfile(@Req() request: RequestWithUser) {
    return this.profileService.getClientProfile(request.user?.sub ?? "");
  }

  @Roles("client")
  @Patch("client/me")
  updateClientProfile(@Req() request: RequestWithUser, @Body() body: unknown) {
    const parsed = updateClientProfileRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "CLIENT_PROFILE_UPDATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.profileService.updateClientProfile(request.user?.sub ?? "", parsed.data);
  }

  @Roles("client")
  @Post("client/me/phone-change/request")
  requestClientPhoneChange(
    @Req() request: RequestWithUser,
    @Body() body: unknown,
  ) {
    const parsed = requestClientPhoneChangeSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "CLIENT_PHONE_CHANGE_REQUEST_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.profileService.requestClientPhoneChange(request.user?.sub ?? "", parsed.data);
  }

  @Roles("client")
  @Post("client/me/phone-change/confirm")
  confirmClientPhoneChange(
    @Req() request: RequestWithUser,
    @Body() body: unknown,
  ) {
    const parsed = confirmClientPhoneChangeSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "CLIENT_PHONE_CHANGE_CONFIRM_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.profileService.confirmClientPhoneChange(request.user?.sub ?? "", parsed.data);
  }

  @Roles("specialist")
  @Get("specialist/me")
  getSpecialistProfile(@Req() request: RequestWithUser) {
    return this.profileService.getSpecialistProfile(request.user?.sub ?? "");
  }

  @Roles("sales_manager")
  @Get("sales-manager/me")
  getSalesManagerProfile(@Req() request: RequestWithUser) {
    return this.profileService.getSalesManagerProfile(request.user?.sub ?? "");
  }
}
