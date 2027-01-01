export interface SendMailOptions {
  from?: string
  to: string | string[]
  subject: string
  text?: string
  html?: string
}

export type EmailTransportType = 'webhook' | 'brevo' | 'resend' | 'none'

function getHttpsProviderConfig() {
  return {
    webhookUrl: (process.env.EMAIL_WEBHOOK_URL || '').trim(),
    webhookSecret: (process.env.EMAIL_WEBHOOK_SECRET || '').trim(),
    brevoApiKey: (process.env.BREVO_API_KEY || '').trim(),
    resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
    resendFrom: (process.env.RESEND_FROM || '').trim(),
    defaultFrom: (
      process.env.SMTP_FROM ||
      process.env.EMAIL_FROM ||
      (process.env.SMTP_USER ? `SOMONNOY <${process.env.SMTP_USER.trim()}>` : 'SOMONNOY Security <noreply@edutech.local>')
    ).trim(),
  }
}

export function getActiveEmailTransport(): EmailTransportType {
  const cfg = getHttpsProviderConfig()
  if (cfg.webhookUrl) return 'webhook'
  if (cfg.brevoApiKey) return 'brevo'
  if (cfg.resendApiKey) return 'resend'
  return 'none'
}

export function parseSenderAddress(rawFrom: string): { name: string; email: string } {
  const match = rawFrom.match(/^\s*"?([^"<]+?)"?\s*<([^>]+)>\s*$/)
  if (match) {
    return { name: match[1].trim() || 'SOMONNOY', email: match[2].trim() }
  }
  return { name: 'SOMONNOY', email: rawFrom.trim() }
}

export function isSmtpConfigured(): boolean {
  return getActiveEmailTransport() !== 'none'
}

export function getSmtpStatus(): {
  configured: boolean
  transport: EmailTransportType
  host: string
  port: number
  user: string | null
} {
  const transport = getActiveEmailTransport()
  return {
    configured: transport !== 'none',
    transport,
    host: transport === 'none' ? 'unconfigured' : `https (${transport})`,
    port: 443,
    user: null,
  }
}

export async function verifySmtpConnection(): Promise<{
  ok: boolean
  transport?: EmailTransportType
  portUsed?: number
  error?: string
}> {
  const transport = getActiveEmailTransport()
  if (transport === 'webhook' || transport === 'brevo' || transport === 'resend') {
    return { ok: true, transport, portUsed: 443 }
  }
  return {
    ok: false,
    error: 'No HTTPS email transport configured (set BREVO_API_KEY, RESEND_API_KEY, or EMAIL_WEBHOOK_URL)',
  }
}

export type OtpEmailPurpose = 'login' | 'reset' | 'registration' | 'email_change' | 'password_change'

const OTP_EMAIL_COPY: Record<OtpEmailPurpose, { subject: string; heading: string; footer: string }> = {
  login: {
    subject: 'SOMONNOY Login Verification Code',
    heading: 'Your login verification code is:',
    footer: 'This verification code expires in 10 minutes. If you did not request this login attempt, please secure your account immediately.',
  },
  reset: {
    subject: 'SOMONNOY Password Reset Verification Code',
    heading: 'Your password reset verification code is:',
    footer: 'This verification code expires in 10 minutes. If you did not request a password reset, you can safely ignore this email.',
  },
  registration: {
    subject: 'SOMONNOY Email Verification Code',
    heading: 'Your institution registration verification code is:',
    footer: 'Enter this verification code within 10 minutes to confirm your administrator email address.',
  },
  email_change: {
    subject: 'SOMONNOY Email Change Verification Code',
    heading: 'Your verification code to update your SOMONNOY email address is:',
    footer: 'Enter this verification code within 10 minutes to confirm your new email address.',
  },
  password_change: {
    subject: 'SOMONNOY Password Change Verification Code',
    heading: 'Your verification code to change your SOMONNOY password is:',
    footer: 'Enter this verification code within 10 minutes. If you did not request this change, secure your account immediately.',
  },
}

function renderSecurityEmailHtml(heading: string, bodyBlock: string, footer: string): string {
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
      <h2 style="color: #4f46e5; margin-top: 0; font-size: 20px;">SOMONNOY</h2>
      <p style="font-size: 15px; color: #1e293b; margin-bottom: 8px;">${heading}</p>
      ${bodyBlock}
      <p style="font-size: 13px; color: #64748b; line-height: 1.5;">${footer}</p>
    </div>
  `
}

async function postEmailJson(
  url: string,
  headers: Record<string, string>,
  payload: Record<string, unknown>,
  providerLabel: string
): Promise<{ sent: boolean; error?: string }> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    })
    if (res.ok) {
      return { sent: true }
    }
    const errText = await res.text().catch(() => res.statusText)
    console.error(`[mailer] ${providerLabel} HTTP ${res.status} error:`, errText.slice(0, 300))
    return { sent: false, error: `${providerLabel} HTTP ${res.status}: ${errText.slice(0, 140)}` }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error(`[mailer] ${providerLabel} request failed:`, msg)
    return { sent: false, error: `${providerLabel}: ${msg}` }
  }
}

async function sendViaHttpsProvider(mail: SendMailOptions): Promise<{ sent: boolean; error?: string }> {
  const cfg = getHttpsProviderConfig()
  const toAddr = Array.isArray(mail.to) ? mail.to.map(String).join(', ') : String(mail.to || '')
  const subject = String(mail.subject || '')
  const text = String(mail.text || '')
  const html = String(mail.html || text)
  const effectiveFrom = String(mail.from || cfg.defaultFrom)
  const sender = parseSenderAddress(effectiveFrom)

  if (cfg.webhookUrl) {
    return postEmailJson(
      cfg.webhookUrl,
      cfg.webhookSecret ? { 'x-webhook-secret': cfg.webhookSecret } : {},
      {
        to: toAddr,
        subject,
        text,
        html,
        from: effectiveFrom,
        ...(cfg.webhookSecret ? { secret: cfg.webhookSecret } : {}),
      },
      'EMAIL_WEBHOOK'
    )
  }

  if (cfg.brevoApiKey) {
    return postEmailJson(
      'https://api.brevo.com/v3/smtp/email',
      { 'api-key': cfg.brevoApiKey, Accept: 'application/json' },
      {
        sender: { name: sender.name, email: sender.email },
        to: [{ email: toAddr }],
        subject,
        htmlContent: html,
        textContent: text,
      },
      'Brevo'
    )
  }

  if (cfg.resendApiKey) {
    const resendSender =
      cfg.resendFrom || (sender.email.endsWith('.local') ? 'SOMONNOY <onboarding@resend.dev>' : effectiveFrom)
    return postEmailJson(
      'https://api.resend.com/emails',
      { Authorization: `Bearer ${cfg.resendApiKey}` },
      {
        from: resendSender,
        to: [toAddr],
        subject,
        html,
        text,
      },
      'Resend'
    )
  }

  return {
    sent: false,
    error: 'No HTTPS email transport configured (set BREVO_API_KEY, RESEND_API_KEY, or EMAIL_WEBHOOK_URL)',
  }
}

export async function sendOtpEmailDetailed(
  to: string,
  code: string,
  purpose: OtpEmailPurpose = 'login'
): Promise<{ sent: boolean; error?: string }> {
  const copy = OTP_EMAIL_COPY[purpose] || OTP_EMAIL_COPY.login
  const safeCode = code.replace(/[<>&"]/g, '')
  return sendViaHttpsProvider({
    to,
    subject: copy.subject,
    text: `${copy.heading} ${safeCode}. ${copy.footer}`,
    html: renderSecurityEmailHtml(
      copy.heading,
      `<div style="font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #059669; padding: 16px 0; font-family: monospace;">${safeCode}</div>`,
      copy.footer
    ),
  })
}

export async function sendOtpEmail(to: string, code: string, purpose: OtpEmailPurpose = 'login'): Promise<boolean> {
  const res = await sendOtpEmailDetailed(to, code, purpose)
  return res.sent
}

export async function sendSecurityNotificationEmail(
  to: string,
  event: 'password_changed' | 'email_changed',
  newEmail?: string
): Promise<boolean> {
  const subject =
    event === 'email_changed'
      ? 'SOMONNOY Security Notice: Email Address Updated'
      : 'SOMONNOY Security Notice: Password Updated'

  const heading =
    event === 'email_changed'
      ? `The email address on your SOMONNOY account was changed to ${newEmail || 'a new address'}.`
      : 'Your SOMONNOY account password has been updated successfully.'

  const footer = 'If you did not make this change, contact your administrator immediately.'

  const res = await sendViaHttpsProvider({
    to,
    subject,
    text: `${heading} ${footer}`,
    html: renderSecurityEmailHtml(heading.replace(/[<>&"]/g, ''), '', footer),
  })
  return res.sent
}
