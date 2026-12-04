import { Injectable } from '@nestjs/common';
import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

@Injectable()
export class StorageService {
  private readonly s3: S3Client;
  private readonly bucket: string;
  private readonly publicBaseUrl: string;

  constructor() {
    this.bucket = process.env.S3_BUCKET || 'goprep-media';
    this.publicBaseUrl = process.env.S3_PUBLIC_BASE_URL || `http://localhost:9000/${this.bucket}`;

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

  /**
   * Presigned PUT URL bound to an exact byte size: `content-length` becomes a signed header,
   * so S3/MinIO rejects an upload whose size differs from the declared (and validated) one.
   */
  async createPresignedUploadUrl(params: {
    objectKey: string;
    mimeType: string;
    contentLength: number;
    expiresInSeconds?: number;
  }): Promise<{ uploadUrl: string; objectKey: string }> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: params.objectKey,
      ContentType: params.mimeType,
      ContentLength: params.contentLength,
    });
    const uploadUrl = await getSignedUrl(this.s3, command, {
      expiresIn: params.expiresInSeconds ?? 600,
      signableHeaders: new Set(['content-length']),
    });
    return { uploadUrl, objectKey: params.objectKey };
  }

  /** Returns size/type of an uploaded object, or null if it does not exist. */
  async headObject(
    objectKey: string,
  ): Promise<{ contentLength: number; contentType: string | undefined } | null> {
    try {
      const res = await this.s3.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: objectKey }),
      );
      return { contentLength: res.ContentLength ?? 0, contentType: res.ContentType };
    } catch (err) {
      const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 404 || (err as { name?: string }).name === 'NotFound') return null;
      throw err;
    }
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
