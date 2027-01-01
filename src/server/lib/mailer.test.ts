// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  getActiveEmailTransport,
  getSmtpStatus,
  parseSenderAddress,
  resolveResendFromAddress,
  sendOtpEmailDetailed,
  verifySmtpConnection,
} from './mailer'
import { resetAllCircuitBreakers } from './circuitBreaker'

describe('mailer HTTPS (port 443) transports & sender parsing', () => {
  const prevEnv = {
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
    EMAIL_WEBHOOK_URL: process.env.EMAIL_WEBHOOK_URL,
    EMAIL_WEBHOOK_SECRET: process.env.EMAIL_WEBHOOK_SECRET,
    BREVO_API_KEY: process.env.BREVO_API_KEY,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_FROM: process.env.RESEND_FROM,
    SMTP_FROM: process.env.SMTP_FROM,
    SUPER_ADMIN_EMAIL: process.env.SUPER_ADMIN_EMAIL,
  }
  const origFetch = globalThis.fetch

  beforeEach(() => {
    resetAllCircuitBreakers()
    delete process.env.EMAIL_PROVIDER
    delete process.env.EMAIL_WEBHOOK_URL
    delete process.env.EMAIL_WEBHOOK_SECRET
    delete process.env.BREVO_API_KEY
    delete process.env.RESEND_API_KEY
    delete process.env.RESEND_FROM
    delete process.env.SMTP_FROM
    delete process.env.SUPER_ADMIN_EMAIL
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

  it('prefers EMAIL_PROVIDER=resend when set and falls back cleanly for unverified freemail senders', async () => {
    process.env.BREVO_API_KEY = 'xkeysib-old'
    process.env.RESEND_API_KEY = 're_live_123'
    process.env.EMAIL_PROVIDER = 'resend'
    process.env.SMTP_FROM = 'SOMONNOY <mygmail@gmail.com>'

    expect(getActiveEmailTransport()).toBe('resend')
    expect(resolveResendFromAddress('', 'SOMONNOY <mygmail@gmail.com>')).toBe('SOMONNOY <onboarding@resend.dev>')
    expect(resolveResendFromAddress('Verify <verify@school.edu.bd>', 'SOMONNOY <mygmail@gmail.com>')).toBe(
      'Verify <verify@school.edu.bd>'
    )

    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 're-2' }), { status: 200 }))
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const res = await sendOtpEmailDetailed('admin@school.edu', '445566', 'registration')
    expect(res).toEqual({ sent: true })
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.resend.com/emails',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('onboarding@resend.dev'),
      })
    )
  })

  it('fails over from failing Brevo transport to Resend when both are configured', async () => {
    process.env.BREVO_API_KEY = 'xkeysib-bad'
    process.env.RESEND_API_KEY = 're_backup_123'
    process.env.RESEND_FROM = 'SOMONNOY <onboarding@resend.dev>'

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 're-ok' }), { status: 200 }))
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const res = await sendOtpEmailDetailed('admin@school.edu', '998877', 'registration')
    expect(res).toEqual({ sent: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1][0]).toBe('https://api.resend.com/emails')
  })

  it('uses SUPER_ADMIN_EMAIL as sender fallback for Brevo and preserves all provider errors when all fail', async () => {
    process.env.BREVO_API_KEY = 'xkeysib-bad'
    process.env.RESEND_API_KEY = 're_bad'
    process.env.SUPER_ADMIN_EMAIL = 'owner@gmail.com'

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('Unrecognized IP', { status: 401 }))
      .mockResolvedValueOnce(new Response('Forbidden', { status: 403 }))
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const res = await sendOtpEmailDetailed('other@gmail.com', '123456', 'registration')
    expect(res.sent).toBe(false)
    expect(res.error).toContain('Brevo HTTP 401')
    expect(res.error).toContain('Resend HTTP 403')
    expect(fetchMock.mock.calls[0][1]?.body).toContain('owner@gmail.com')
  })
})
