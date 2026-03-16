import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module";
import { SmsModule } from "../integrations/sms/sms.module";
import { StorageModule } from "../storage/storage.module";
import { ProfileController } from "./profile.controller";
import { ProfileService } from "./profile.service";

@Module({
  imports: [AuthModule, SmsModule, StorageModule],
  controllers: [ProfileController],
  providers: [ProfileService],
  exports: [ProfileService],
})
export class ProfileModule {}
