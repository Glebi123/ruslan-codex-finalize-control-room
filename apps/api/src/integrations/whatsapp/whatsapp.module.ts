import { forwardRef, Module } from "@nestjs/common";

import { AuditModule } from "../../audit/audit.module";
import { DatabaseModule } from "../../database/database.module";
import { OrdersModule } from "../../orders/orders.module";
import { RedisModule } from "../../redis/redis.module";
import { MessageProxyService } from "./message-proxy.service";
import { ConversationStateService } from "./conversation-state.service";
import { QualifierService } from "./qualifier.service";
import { WhatsappController } from "./whatsapp.controller";
import { WhatsappService } from "./whatsapp.service";

@Module({
  imports: [
    forwardRef(() => AuditModule),
    DatabaseModule,
    RedisModule,
    forwardRef(() => OrdersModule),
  ],
  controllers: [WhatsappController],
  providers: [
    WhatsappService,
    ConversationStateService,
    QualifierService,
    MessageProxyService,
  ],
  exports: [
    WhatsappService,
    ConversationStateService,
    QualifierService,
    MessageProxyService,
  ],
})
export class WhatsappModule {}
