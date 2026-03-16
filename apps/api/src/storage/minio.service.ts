import { Inject, Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { Client } from "minio";

import { AppConfigService } from "../config/app-config.service";

@Injectable()
export class MinioService implements OnModuleInit {
  private readonly logger = new Logger(MinioService.name);
  private readonly client: Client;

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

    return this.client.presignedGetObject(storageBucket, storageKey, 60 * 60);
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
}
