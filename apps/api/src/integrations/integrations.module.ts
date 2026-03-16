import { forwardRef, Module } from "@nestjs/common";

import { AiModule } from "./ai/ai.module";
import { SmsModule } from "./sms/sms.module";
import { TelephonyModule } from "./telephony/telephony.module";
import { WhatsappModule } from "./whatsapp/whatsapp.module";

@Module({
  imports: [forwardRef(() => WhatsappModule), TelephonyModule, AiModule, SmsModule],
  exports: [WhatsappModule, TelephonyModule, AiModule, SmsModule],
})
export class IntegrationsModule {}
