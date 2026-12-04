import { Injectable } from '@nestjs/common';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

@Injectable()
export class StorageService {
  private readonly s3: S3Client;
  private readonly bucket: string;
  private readonly publicBaseUrl: string;

  constructor() {
    this.bucket = process.env.S3_BUCKET || 'goprep-media';
    this.publicBaseUrl =
      process.env.S3_PUBLIC_BASE_URL || `http://localhost:9000/${this.bucket}`;

    this.s3 = new S3Client({
      region: process.env.S3_REGION || 'us-east-1',
      endpoint: process.env.S3_ENDPOINT || 'http://localhost:9000',
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID || 'goprep',
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || 'goprep_minio_secret',
      },
    });
  }

  async createPresignedUploadUrl(params: {
    objectKey: string;
    mimeType: string;
    expiresInSeconds?: number;
  }): Promise<{ uploadUrl: string; objectKey: string }> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: params.objectKey,
      ContentType: params.mimeType,
    });
    const uploadUrl = await getSignedUrl(this.s3, command, {
      expiresIn: params.expiresInSeconds ?? 600,
    });
    return { uploadUrl, objectKey: params.objectKey };
  }

  async createPresignedDownloadUrl(objectKey: string, expiresInSeconds = 3600): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: objectKey,
    });
    return getSignedUrl(this.s3, command, { expiresIn: expiresInSeconds });
  }

  async putObject(params: {
    objectKey: string;
    body: Buffer;
    contentType: string;
  }): Promise<string> {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: params.objectKey,
        Body: params.body,
        ContentType: params.contentType,
      }),
    );
    return `${this.publicBaseUrl.replace(/\/$/, '')}/${params.objectKey}`;
  }

  getPublicUrl(objectKey: string): string {
    return `${this.publicBaseUrl.replace(/\/$/, '')}/${objectKey}`;
  }
}
