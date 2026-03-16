import { forwardRef, Module } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

import { DatabaseModule } from "../database/database.module";
import { IntegrationsModule } from "../integrations/integrations.module";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { JwtService } from "./jwt.service";
import { RolesGuard } from "./roles.guard";

@Module({
  imports: [DatabaseModule, forwardRef(() => IntegrationsModule)],
  controllers: [AuthController],
  providers: [AuthService, JwtService, JwtAuthGuard, RolesGuard, Reflector],
  exports: [AuthService, JwtService, JwtAuthGuard, RolesGuard],
})
export class AuthModule {}
