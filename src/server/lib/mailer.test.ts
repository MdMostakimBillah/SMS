// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  getActiveEmailTransport,
  getSmtpStatus,
  parseSenderAddress,
  sendOtpEmailDetailed,
  verifySmtpConnection,
} from './mailer'

describe('mailer HTTPS (port 443) transports & sender parsing', () => {
  const prevEnv = {
    EMAIL_WEBHOOK_URL: process.env.EMAIL_WEBHOOK_URL,
    EMAIL_WEBHOOK_SECRET: process.env.EMAIL_WEBHOOK_SECRET,
    BREVO_API_KEY: process.env.BREVO_API_KEY,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_FROM: process.env.RESEND_FROM,
  }
  const origFetch = globalThis.fetch

  beforeEach(() => {
    delete process.env.EMAIL_WEBHOOK_URL
    delete process.env.EMAIL_WEBHOOK_SECRET
    delete process.env.BREVO_API_KEY
    delete process.env.RESEND_API_KEY
    delete process.env.RESEND_FROM
  })

  afterEach(() => {
    globalThis.fetch = origFetch
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
    vi.restoreAllMocks()
  })

  it('parses formatted display-name and plain sender addresses', () => {
    expect(parseSenderAddress('SOMONNOY Security <sender@gmail.com>')).toEqual({
      name: 'SOMONNOY Security',
      email: 'sender@gmail.com',
    })
    expect(parseSenderAddress('plain@gmail.com')).toEqual({
      name: 'SOMONNOY',
      email: 'plain@gmail.com',
    })
  })

  it('delivers OTP via Brevo HTTPS API (port 443) when BREVO_API_KEY is configured', async () => {
    process.env.BREVO_API_KEY = 'xkeysib-test-123'
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ messageId: 'msg-1' }), { status: 201 }))
    globalThis.fetch = fetchMock as unknown as typeof fetch

    expect(getActiveEmailTransport()).toBe('brevo')
    expect(getSmtpStatus()).toMatchObject({ configured: true, transport: 'brevo', port: 443 })
    expect(await verifySmtpConnection()).toEqual({ ok: true, transport: 'brevo', portUsed: 443 })

    const res = await sendOtpEmailDetailed('admin@school.edu', '654321', 'login')
    expect(res).toEqual({ sent: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('delivers OTP via Resend HTTPS API (port 443) when RESEND_API_KEY is configured', async () => {
    process.env.RESEND_API_KEY = 're_test_123'
    process.env.RESEND_FROM = 'SOMONNOY <onboarding@resend.dev>'
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 're-1' }), { status: 200 }))
    globalThis.fetch = fetchMock as unknown as typeof fetch

    expect(getActiveEmailTransport()).toBe('resend')
    const res = await sendOtpEmailDetailed('admin@school.edu', '112233', 'reset')
    expect(res).toEqual({ sent: true })
  })

  it('delivers OTP via custom HTTPS webhook when EMAIL_WEBHOOK_URL is configured', async () => {
    process.env.EMAIL_WEBHOOK_URL = 'https://script.google.com/macros/s/test/exec'
    process.env.EMAIL_WEBHOOK_SECRET = 'sec-99'
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }))
    globalThis.fetch = fetchMock as unknown as typeof fetch

    expect(getActiveEmailTransport()).toBe('webhook')
    const res = await sendOtpEmailDetailed('super@edutech.bd', '778899', 'login')
    expect(res).toEqual({ sent: true })
  })
})
