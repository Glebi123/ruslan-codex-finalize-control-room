import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";

import { AnalyticsModule } from "./analytics/analytics.module";
import { AuditModule } from "./audit/audit.module";
import { AdminModule } from "./admin/admin.module";
import { AuthModule } from "./auth/auth.module";
import { AppConfigModule } from "./config/app-config.module";
import { AppConfigService } from "./config/app-config.service";
import { validateEnv } from "./config/env.schema";
import { DatabaseModule } from "./database/database.module";
import { DocumentsModule } from "./documents/documents.module";
import { HealthController } from "./health/health.controller";
import { IntegrationsModule } from "./integrations/integrations.module";
import { JobsModule } from "./jobs/jobs.module";
import { ManagementModule } from "./management/management.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { OrdersModule } from "./orders/orders.module";
import { ProfileModule } from "./profile/profile.module";
import { RedisModule } from "./redis/redis.module";
import { RoutingModule } from "./routing/routing.module";
import { CategoriesModule } from "./categories/categories.module";
import { TenantsModule } from "./tenants/tenants.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        "apps/api/.env",
        "apps/api/.env.local",
        ".env",
        ".env.local",
        "../../.env",
        "../../.env.local",
      ],
      validate: (config) => validateEnv(config),
    }),
    AppConfigModule,
    DatabaseModule,
    RedisModule,
    AuditModule,
    AnalyticsModule,
    AdminModule,
    AuthModule,
    IntegrationsModule,
    NotificationsModule,
    JobsModule,
    ManagementModule,
    DocumentsModule,
    ProfileModule,
    CategoriesModule,
    TenantsModule,
    RoutingModule,
    OrdersModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
