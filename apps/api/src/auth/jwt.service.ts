import { Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import jwt from "jsonwebtoken";

import { AppConfigService } from "../config/app-config.service";
import type {
  AccessTokenPayload,
  RefreshTokenPayload,
  SessionLoginRequest,
} from "./auth.types";

@Injectable()
export class JwtService {
  constructor(
    @Inject(AppConfigService)
    private readonly appConfigService: AppConfigService,
  ) {}

  issueTokens(input: SessionLoginRequest) {
    const accessPayload: AccessTokenPayload = {
      sub: input.userId,
      role: input.role,
      phone: input.phone,
      fullName: input.fullName,
      type: "access",
    };

    const refreshPayload: RefreshTokenPayload = {
      sub: input.userId,
      role: input.role,
      type: "refresh",
    };

    return {
      accessToken: jwt.sign(accessPayload, this.appConfigService.jwtSecret, {
        expiresIn: "1h",
      }),
      refreshToken: jwt.sign(refreshPayload, this.appConfigService.jwtRefreshSecret, {
        expiresIn: "30d",
      }),
      user: accessPayload,
    };
  }

  verifyAccessToken(token: string) {
    try {
      const payload = jwt.verify(token, this.appConfigService.jwtSecret);
      return payload as AccessTokenPayload;
    } catch {
      throw new UnauthorizedException("Invalid access token");
    }
  }
}
