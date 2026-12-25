import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  getActiveEmailTransport,
  getSmtpStatus,
  parseSenderAddress,
  sendOtpEmailDetailed,
  verifySmtpConnection,
} from './mailer.js'

describe('mailer HTTPS (port 443) transports & sender parsing', () => {
  const prevEnv = {
    EMAIL_WEBHOOK_URL: process.env.EMAIL_WEBHOOK_URL,
    EMAIL_WEBHOOK_SECRET: process.env.EMAIL_WEBHOOK_SECRET,
    BREVO_API_KEY: process.env.BREVO_API_KEY,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_FROM: process.env.RESEND_FROM,
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
  }
  const origFetch = globalThis.fetch

  beforeEach(() => {
    delete process.env.EMAIL_WEBHOOK_URL
    delete process.env.EMAIL_WEBHOOK_SECRET
    delete process.env.BREVO_API_KEY
    delete process.env.RESEND_API_KEY
    delete process.env.RESEND_FROM
    delete process.env.SMTP_HOST
    delete process.env.SMTP_PORT
    delete process.env.SMTP_USER
    delete process.env.SMTP_PASS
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
    expect(parseSenderAddress('EduTech Security <sender@gmail.com>')).toEqual({
      name: 'EduTech Security',
      email: 'sender@gmail.com',
    })
    expect(parseSenderAddress('plain@gmail.com')).toEqual({
      name: 'EduTech SMS',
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
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.brevo.com/v3/smtp/email')
    expect((init?.headers as Record<string, string>)['api-key']).toBe('xkeysib-test-123')
    const body = JSON.parse(String(init?.body))
    expect(body.to).toEqual([{ email: 'admin@school.edu' }])
    expect(body.textContent).toContain('654321')
  })

  it('delivers OTP via Resend HTTPS API (port 443) when RESEND_API_KEY is configured', async () => {
    process.env.RESEND_API_KEY = 're_test_123'
    process.env.RESEND_FROM = 'EduTech <onboarding@resend.dev>'
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 're-1' }), { status: 200 }))
    globalThis.fetch = fetchMock as unknown as typeof fetch

    expect(getActiveEmailTransport()).toBe('resend')
    const res = await sendOtpEmailDetailed('admin@school.edu', '112233', 'reset')
    expect(res).toEqual({ sent: true })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.resend.com/emails')
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer re_test_123')
    const body = JSON.parse(String(init?.body))
    expect(body.from).toBe('EduTech <onboarding@resend.dev>')
    expect(body.to).toEqual(['admin@school.edu'])
    expect(body.text).toContain('112233')
  })

  it('delivers OTP via custom HTTPS webhook when EMAIL_WEBHOOK_URL is configured', async () => {
    process.env.EMAIL_WEBHOOK_URL = 'https://script.google.com/macros/s/test/exec'
    process.env.EMAIL_WEBHOOK_SECRET = 'sec-99'
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }))
    globalThis.fetch = fetchMock as unknown as typeof fetch

    expect(getActiveEmailTransport()).toBe('webhook')
    const res = await sendOtpEmailDetailed('super@edutech.bd', '778899', 'login')
    expect(res).toEqual({ sent: true })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://script.google.com/macros/s/test/exec')
    expect((init?.headers as Record<string, string>)['x-webhook-secret']).toBe('sec-99')
    const body = JSON.parse(String(init?.body))
    expect(body.to).toBe('super@edutech.bd')
    expect(body.secret).toBe('sec-99')
    expect(body.text).toContain('778899')
  })

  it('picks up SMTP credentials loaded after module import (Next.js hydrateEnvFiles)', () => {
    expect(getActiveEmailTransport()).toBe('none')
    expect(getSmtpStatus().configured).toBe(false)

    process.env.SMTP_HOST = 'smtp.gmail.com'
    process.env.SMTP_PORT = '587'
    process.env.SMTP_USER = 'security@edutech.bd'
    process.env.SMTP_PASS = 'abcd efgh ijkl mnop'

    expect(getActiveEmailTransport()).toBe('smtp')
    expect(getSmtpStatus()).toMatchObject({
      configured: true,
      transport: 'smtp',
      host: 'smtp.gmail.com',
      port: 587,
      user: 'se***@edutech.bd',
    })
  })
})
