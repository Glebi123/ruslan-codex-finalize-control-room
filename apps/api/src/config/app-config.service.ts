import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { AppEnv } from "./env.schema";

@Injectable()
export class AppConfigService {
  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService<AppEnv, true>,
  ) {}

  get port() {
    return this.configService.get("PORT", { infer: true });
  }

  get databaseUrl() {
    return this.configService.get("DATABASE_URL", { infer: true });
  }

  get apiPrefix() {
    return this.configService.get("API_PREFIX", { infer: true });
  }

  get corsOrigins() {
    return this.configService
      .get("CORS_ORIGINS", { infer: true })
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean);
  }

  get envName() {
    return this.configService.get("NODE_ENV", { infer: true });
  }

  get jwtSecret() {
    return this.configService.get("JWT_SECRET", { infer: true });
  }

  get jwtRefreshSecret() {
    return this.configService.get("JWT_REFRESH_SECRET", { infer: true });
  }

  get redisHost() {
    return this.configService.get("REDIS_HOST", { infer: true });
  }

  get redisPort() {
    return this.configService.get("REDIS_PORT", { infer: true });
  }

  get redisPassword() {
    return this.configService.get("REDIS_PASSWORD", { infer: true });
  }

  get minioEndpoint() {
    return this.configService.get("MINIO_ENDPOINT", { infer: true });
  }

  get minioPort() {
    return this.configService.get("MINIO_PORT", { infer: true });
  }

  get minioUseSsl() {
    return this.configService.get("MINIO_USE_SSL", { infer: true });
  }

  get minioUser() {
    return this.configService.get("MINIO_USER", { infer: true });
  }

  get minioPassword() {
    return this.configService.get("MINIO_PASSWORD", { infer: true });
  }

  get minioDocumentsBucket() {
    return this.configService.get("MINIO_BUCKET", { infer: true });
  }

  get whatsappApiToken() {
    return this.configService.get("WHATSAPP_API_TOKEN", { infer: true });
  }

  get whatsappPhoneNumberId() {
    return this.configService.get("WHATSAPP_PHONE_NUMBER_ID", { infer: true });
  }

  get whatsappVerifyToken() {
    return this.configService.get("WHATSAPP_VERIFY_TOKEN", { infer: true });
  }

  get qcWhatsappNumber() {
    return this.configService.get("QC_WHATSAPP_NUMBER", { infer: true });
  }

  get appDownloadUrl() {
    return this.configService.get("APP_DOWNLOAD_URL", { infer: true });
  }

  get openAiApiKey() {
    return this.configService.get("OPENAI_API_KEY", { infer: true });
  }

  get openAiModel() {
    return this.configService.get("OPENAI_MODEL", { infer: true });
  }

  get binotelApiUrl() {
    return this.configService.get("BINOTEL_API_URL", { infer: true });
  }

  get callCenterNumber() {
    return this.configService.get("CALL_CENTER_NUMBER", { infer: true });
  }

  get publicIntegrationSummary() {
    return {
      database: "postgresql",
      redis: {
        host: this.configService.get("REDIS_HOST", { infer: true }),
        port: this.configService.get("REDIS_PORT", { infer: true }),
      },
      minio: {
        endpoint: this.configService.get("MINIO_ENDPOINT", { infer: true }),
        port: this.configService.get("MINIO_PORT", { infer: true }),
        useSsl: this.configService.get("MINIO_USE_SSL", { infer: true }),
        user: this.configService.get("MINIO_USER", { infer: true }),
        documentsBucket: this.configService.get("MINIO_BUCKET", { infer: true }),
      },
      whatsapp: {
        phoneNumberId: this.configService.get("WHATSAPP_PHONE_NUMBER_ID", { infer: true }),
        businessAccountId: this.configService.get("WHATSAPP_BUSINESS_ACCOUNT_ID", { infer: true }),
        qcNumber: this.configService.get("QC_WHATSAPP_NUMBER", { infer: true }),
      },
      openai: {
        model: this.configService.get("OPENAI_MODEL", { infer: true }),
        whisperModel: this.configService.get("OPENAI_WHISPER_MODEL", { infer: true }),
      },
      binotel: {
        apiUrl: this.configService.get("BINOTEL_API_URL", { infer: true }),
        callCenterNumber: this.configService.get("CALL_CENTER_NUMBER", { infer: true }),
      },
    };
  }
}
