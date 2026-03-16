import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";
import { DocumentsModule } from "../documents/documents.module";
import { JobsModule } from "../jobs/jobs.module";
import { OrdersModule } from "../orders/orders.module";
import { ManagementController } from "./management.controller";
import { ManagementService } from "./management.service";

@Module({
  imports: [AuditModule, AuthModule, DocumentsModule, JobsModule, OrdersModule],
  controllers: [ManagementController],
  providers: [ManagementService],
  exports: [ManagementService],
})
export class ManagementModule {}
