import { forwardRef, Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";
import { DocumentsModule } from "../documents/documents.module";
import { IntegrationsModule } from "../integrations/integrations.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { JobsModule } from "../jobs/jobs.module";
import { RoutingModule } from "../routing/routing.module";
import { StorageModule } from "../storage/storage.module";
import { ChatGateway } from "./chat.gateway";
import { ChatSocketService } from "./chat-socket.service";
import { OrdersController } from "./orders.controller";
import { OrdersService } from "./orders.service";
import { VoiceMessagesService } from "./voice-messages.service";

@Module({
  imports: [
    AuditModule,
    forwardRef(() => AuthModule),
    DocumentsModule,
    forwardRef(() => IntegrationsModule),
    NotificationsModule,
    RoutingModule,
    forwardRef(() => JobsModule),
    StorageModule,
  ],
  controllers: [OrdersController],
  providers: [OrdersService, ChatGateway, ChatSocketService, VoiceMessagesService],
  exports: [OrdersService, VoiceMessagesService],
})
export class OrdersModule {}
