import { forwardRef, Module } from "@nestjs/common";

import { DatabaseModule } from "../../database/database.module";
import { OrdersModule } from "../../orders/orders.module";
import { AiModule } from "../ai/ai.module";
import { SmsModule } from "../sms/sms.module";
import { WhatsappModule } from "../whatsapp/whatsapp.module";

import { TelephonyController } from "./telephony.controller";
import { TelephonyService } from "./telephony.service";

@Module({
  imports: [
    DatabaseModule,
    AiModule,
    SmsModule,
    forwardRef(() => OrdersModule),
    forwardRef(() => WhatsappModule),
  ],
  controllers: [TelephonyController],
  providers: [TelephonyService],
  exports: [TelephonyService],
})
export class TelephonyModule {}
