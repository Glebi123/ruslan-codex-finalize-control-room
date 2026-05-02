import { Inject, Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { Client } from "minio";

import { AppConfigService } from "../config/app-config.service";

@Injectable()
export class MinioService implements OnModuleInit {
  private readonly logger = new Logger(MinioService.name);
  private readonly client: Client;
  private readonly publicClient: Client;

  constructor(
    @Inject(AppConfigService)
    private readonly appConfigService: AppConfigService,
  ) {
    this.client = new Client({
      endPoint: this.appConfigService.minioEndpoint,
      port: this.appConfigService.minioPort,
      useSSL: this.appConfigService.minioUseSsl,
      accessKey: this.appConfigService.minioUser,
      secretKey: this.appConfigService.minioPassword,
    });
    this.publicClient = new Client({
      endPoint: this.appConfigService.minioPublicEndpoint,
      port: this.appConfigService.minioPublicPort,
      useSSL: this.appConfigService.minioPublicUseSsl,
      accessKey: this.appConfigService.minioUser,
      secretKey: this.appConfigService.minioPassword,
    });
  }

  async onModuleInit() {
    try {
      await this.ensureBucket(this.appConfigService.minioDocumentsBucket);
    } catch (error) {
      this.logger.warn(`MinIO storage disabled: ${(error as Error).message}`);
    }
  }

  async uploadDocumentHtml(objectKey: string, html: string) {
    return this.uploadDocumentBuffer(
      objectKey,
      Buffer.from(html, "utf8"),
      "text/html; charset=utf-8",
    );
  }

  async uploadDocumentBase64(objectKey: string, contentBase64: string, mimeType: string) {
    return this.uploadDocumentBuffer(
      objectKey,
      Buffer.from(contentBase64, "base64"),
      mimeType,
    );
  }

  async getDocumentDownloadUrl(storageBucket: string, storageKey: string) {
    await this.ensureBucket(storageBucket);

    return this.publicClient.presignedGetObject(storageBucket, storageKey, 60 * 60);
  }

  async getDocumentObjectBuffer(storageBucket: string, storageKey: string) {
    await this.ensureBucket(storageBucket);
    const stream = await this.client.getObject(storageBucket, storageKey);
    const chunks: Buffer[] = [];

    return new Promise<Buffer>((resolve, reject) => {
      stream.on("data", (chunk) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      stream.on("end", () => resolve(Buffer.concat(chunks)));
      stream.on("error", reject);
    });
  }

  private async ensureBucket(bucket: string) {
    const exists = await this.client.bucketExists(bucket);
    if (!exists) {
      await this.client.makeBucket(bucket);
    }
  }

  private async uploadDocumentBuffer(objectKey: string, body: Buffer, mimeType: string) {
    const bucket = this.appConfigService.minioDocumentsBucket;
    await this.ensureBucket(bucket);

    await this.client.putObject(bucket, objectKey, body, body.length, {
      "Content-Type": mimeType,
    });

    return {
      storageBucket: bucket,
      storageKey: objectKey,
    };
  }

  // Voice messages support
  async uploadVoiceMessage(input: {
    orderId: string;
    messageId: string;
    buffer: Buffer;
    mimeType: string;
    direction: 'inbound' | 'outbound' | 'internal';
  }): Promise<string> {
    const bucket = 'eco-service-voice-messages';
    await this.ensureBucket(bucket);

    const objectKey = `${input.direction}/${input.orderId}/${input.messageId}.${this.getExtensionFromMimeType(input.mimeType)}`;

    await this.client.putObject(bucket, objectKey, input.buffer, input.buffer.length, {
      "Content-Type": input.mimeType,
    });

    this.logger.log(
      `Voice message uploaded: bucket=${bucket}, key=${objectKey}, size=${input.buffer.length}`,
    );

    return objectKey;
  }

  async getVoiceMessageSignedUrl(objectKey: string, expirySeconds = 900): Promise<string> {
    const bucket = 'eco-service-voice-messages';
    await this.ensureBucket(bucket);

    return this.publicClient.presignedGetObject(bucket, objectKey, expirySeconds);
  }

  async getVoiceMessageBuffer(objectKey: string): Promise<Buffer> {
    const bucket = 'eco-service-voice-messages';
    await this.ensureBucket(bucket);

    const stream = await this.client.getObject(bucket, objectKey);
    const chunks: Buffer[] = [];

    return new Promise<Buffer>((resolve, reject) => {
      stream.on("data", (chunk) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      stream.on("end", () => resolve(Buffer.concat(chunks)));
      stream.on("error", reject);
    });
  }

  async deleteVoiceMessage(objectKey: string): Promise<void> {
    const bucket = 'eco-service-voice-messages';
    await this.ensureBucket(bucket);

    await this.client.removeObject(bucket, objectKey);
    this.logger.log(`Voice message deleted: bucket=${bucket}, key=${objectKey}`);
  }

  private getExtensionFromMimeType(mimeType: string): string {
    const map: Record<string, string> = {
      'audio/ogg': 'ogg',
      'audio/mpeg': 'mp3',
      'audio/mp4': 'm4a',
      'audio/webm': 'webm',
      'audio/wav': 'wav',
      'audio/3gpp': '3gp',
      'audio/aac': 'aac',
    };

    return map[mimeType] || 'ogg';
  }
}
