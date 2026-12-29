import { GetObjectCommand, PutObjectCommand, DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

/**
 * Media storage abstraction (Cloudflare R2 via S3-compatible API).
 * Compatible with Next.js App Router and Cloudflare Workers (uses Web ReadableStream).
 */
export interface MediaStorage {
  put(objectKey: string, body: Uint8Array | Buffer, contentType: string): Promise<void>
  getStream(objectKey: string): Promise<ReadableStream<Uint8Array>>
  delete(objectKey: string): Promise<void>
  presignGet(objectKey: string, ttlSeconds: number): Promise<string>
}

export interface R2Config {
  accountId: string
  accessKeyId: string
  secretAccessKey: string
  mediaBucket: string
}

export class R2Storage implements MediaStorage {
  private readonly client: S3Client
  private readonly mediaBucket: string

  constructor(config: R2Config) {
    this.mediaBucket = config.mediaBucket
    this.client = new S3Client({
      region: 'auto',
      endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    })
  }

  async put(objectKey: string, body: Uint8Array | Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({ Bucket: this.mediaBucket, Key: objectKey, Body: body, ContentType: contentType })
    )
  }

  async getStream(objectKey: string): Promise<ReadableStream<Uint8Array>> {
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.mediaBucket, Key: objectKey }))
    if (!res.Body) throw new Error('R2 returned an empty body')
    const body = res.Body as {
      transformToWebStream?: () => ReadableStream<Uint8Array>
      transformToByteArray?: () => Promise<Uint8Array>
    }
    if (typeof body.transformToWebStream === 'function') {
      return body.transformToWebStream()
    }
    if (typeof body.transformToByteArray === 'function') {
      const bytes = await body.transformToByteArray()
      return new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bytes)
          controller.close()
        },
      })
    }
    return res.Body as unknown as ReadableStream<Uint8Array>
  }

  async delete(objectKey: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.mediaBucket, Key: objectKey }))
  }

  async presignGet(objectKey: string, ttlSeconds: number): Promise<string> {
    const command = new GetObjectCommand({ Bucket: this.mediaBucket, Key: objectKey })
    return getSignedUrl(this.client, command, { expiresIn: ttlSeconds })
  }
}

export function createStorageFromEnv(env: Record<string, string | undefined> = process.env): MediaStorage | null {
  const accountId = env.R2_ACCOUNT_ID?.trim()
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim()
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim()
  const mediaBucket = env.R2_MEDIA_BUCKET?.trim()
  if (!accountId || !accessKeyId || !secretAccessKey || !mediaBucket) return null
  return new R2Storage({ accountId, accessKeyId, secretAccessKey, mediaBucket })
}
