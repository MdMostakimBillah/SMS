import type { S3Client } from '@aws-sdk/client-s3'

/**
 * Media storage abstraction (Cloudflare R2 via S3-compatible API).
 * Compatible with Next.js App Router and Cloudflare Workers (uses Web ReadableStream).
 * AWS SDK packages are dynamically imported on first use so non-media requests pay
 * zero startup parse/CPU cost inside Cloudflare Workers isolates.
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
  private readonly config: R2Config
  private readonly mediaBucket: string
  private s3Promise: Promise<{
    client: S3Client
    s3: typeof import('@aws-sdk/client-s3')
  }> | null = null

  constructor(config: R2Config) {
    this.config = config
    this.mediaBucket = config.mediaBucket
  }

  private getS3() {
    if (!this.s3Promise) {
      this.s3Promise = import('@aws-sdk/client-s3')
        .then((s3) => ({
          s3,
          client: new s3.S3Client({
            region: 'auto',
            endpoint: `https://${this.config.accountId}.r2.cloudflarestorage.com`,
            credentials: {
              accessKeyId: this.config.accessKeyId,
              secretAccessKey: this.config.secretAccessKey,
            },
          }),
        }))
        .catch((err) => {
          this.s3Promise = null
          throw err
        })
    }
    return this.s3Promise
  }

  async put(objectKey: string, body: Uint8Array | Buffer, contentType: string): Promise<void> {
    const { client, s3 } = await this.getS3()
    await client.send(
      new s3.PutObjectCommand({ Bucket: this.mediaBucket, Key: objectKey, Body: body, ContentType: contentType })
    )
  }

  async getStream(objectKey: string): Promise<ReadableStream<Uint8Array>> {
    const { client, s3 } = await this.getS3()
    const res = await client.send(new s3.GetObjectCommand({ Bucket: this.mediaBucket, Key: objectKey }))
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
    const { client, s3 } = await this.getS3()
    await client.send(new s3.DeleteObjectCommand({ Bucket: this.mediaBucket, Key: objectKey }))
  }

  async presignGet(objectKey: string, ttlSeconds: number): Promise<string> {
    const [{ client, s3 }, { getSignedUrl }] = await Promise.all([
      this.getS3(),
      import('@aws-sdk/s3-request-presigner'),
    ])
    const command = new s3.GetObjectCommand({ Bucket: this.mediaBucket, Key: objectKey })
    return getSignedUrl(client, command, { expiresIn: ttlSeconds })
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
