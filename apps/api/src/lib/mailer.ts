import nodemailer, { type Transporter, type TransportOptions, type SendMailOptions } from 'nodemailer'

interface ResolvedSmtpConfig {
  host: string
  configuredPort: number
  alternatePort: number | null
  user: string
  pass: string
  from: string
  connectionTimeout: number
}

function resolveSmtpConfig(): ResolvedSmtpConfig {
  const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim()
  const configuredPort = Number(process.env.SMTP_PORT) || 465
  const user = (process.env.SMTP_USER || process.env.GMAIL_USER || '').trim()
  const rawPass = (process.env.SMTP_PASS || process.env.GMAIL_PASS || process.env.GMAIL_APP_PASSWORD || '').trim()
  // Google displays App Passwords in 4-character groups separated by spaces (e.g. "abcd efgh ijkl mnop");
  // strip internal whitespace for Gmail / 16-char grouped passwords so copy-pasted env values authenticate reliably.
  const pass = host.includes('gmail') || /^[a-z]{4}(\s+[a-z]{4}){3}$/i.test(rawPass)
    ? rawPass.replace(/\s+/g, '')
    : rawPass
  const from = (process.env.SMTP_FROM || (user ? `EduTech SMS <${user}>` : 'EduTech Security <noreply@edutech.local>')).trim()
  // Per-attempt budget. Two sequential attempts must stay under the 25s client fetch
  // timeout used by the login/verification requests, so each attempt gets ~10s.
  // Overridable via SMTP_TIMEOUT_MS for slow or rate-limited networks.
  const connectionTimeout = Number(process.env.SMTP_TIMEOUT_MS) || 10000
  const alternatePort = configuredPort === 465 ? 587 : configuredPort === 587 ? 465 : null
  return { host, configuredPort, alternatePort, user, pass, from, connectionTimeout }
}

function buildTransporter(cfg: ResolvedSmtpConfig, targetPort: number): Transporter {
  return nodemailer.createTransport({
    host: cfg.host,
    port: targetPort,
    secure: targetPort === 465,
    ...(targetPort === 587 ? { requireTLS: true } : {}),
    auth: { user: cfg.user, pass: cfg.pass },
    // Force IPv4: cloud hosts (e.g. Render) frequently blackhole outbound IPv6 causing 8s+ stalls on Gmail AAAA records.
    family: 4,
    connectionTimeout: cfg.connectionTimeout,
    greetingTimeout: cfg.connectionTimeout,
    socketTimeout: Math.round(cfg.connectionTimeout * 1.5),
  } as TransportOptions)
}

/** Short pause between attempts so a brief network blip can recover. */
const RETRY_DELAY_MS = 400

/** Error codes where retrying (or switching ports) can never succeed. */
const PERMANENT_SMTP_CODES = new Set(['EAUTH', 'EENVELOPE', 'EMESSAGE'])

/** Codes that indicate a transient network-level failure worth retrying. */
const TRANSIENT_SMTP_CODES = new Set([
  'ETIMEDOUT',
  'ECONNECTION',
  'ESOCKET',
  'EDNS',
  'EPIPE',
  'ECONNRESET',
  'ECONNREFUSED',
])

/**
 * Distinguish transient network failures (safe to retry / switch ports) from
 * permanent ones (bad credentials, rejected address) where retrying only
 * burns the request timeout.
 */
function isTransientSmtpError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : ''
  if (code && PERMANENT_SMTP_CODES.has(code)) return false
  if (code && TRANSIENT_SMTP_CODES.has(code)) return true

  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase()
  // SMTP auth/rejection replies (e.g. "535-5.7.8 Username and Password not accepted")
  if (/\b5\d\d\b|authentication|not accepted|policy/i.test(msg) && !/timeout|timed out/.test(msg)) {
    return false
  }
  return /timeout|timed out|greeting|socket|connection|network|dns|econn|epipe/i.test(msg)
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

let cachedSmtpKey = ''
let cachedTransporter: Transporter | null = null
let cachedFallbackTransporter: Transporter | null = null

function getSmtpTransporters(cfg: ResolvedSmtpConfig): {
  transporter: Transporter | null
  fallbackTransporter: Transporter | null
} {
  if (!cfg.user || !cfg.pass) {
    cachedSmtpKey = ''
    cachedTransporter = null
    cachedFallbackTransporter = null
    return { transporter: null, fallbackTransporter: null }
  }
  const key = `${cfg.host}|${cfg.configuredPort}|${cfg.user}|${cfg.pass}|${cfg.connectionTimeout}`
  if (key === cachedSmtpKey && cachedTransporter) {
    return { transporter: cachedTransporter, fallbackTransporter: cachedFallbackTransporter }
  }
  try {
    cachedTransporter = buildTransporter(cfg, cfg.configuredPort)
    cachedFallbackTransporter =
      cfg.alternatePort && cfg.host.includes('gmail')
        ? buildTransporter(cfg, cfg.alternatePort)
        : null
    cachedSmtpKey = key
  } catch (err) {
    console.warn('[mailer] Failed to initialize nodemailer transporter:', err)
    cachedTransporter = null
    cachedFallbackTransporter = null
    cachedSmtpKey = ''
  }
  return { transporter: cachedTransporter, fallbackTransporter: cachedFallbackTransporter }
}

export type EmailTransportType = 'webhook' | 'brevo' | 'resend' | 'smtp' | 'none'

function getHttpsProviderConfig() {
  return {
    webhookUrl: (process.env.EMAIL_WEBHOOK_URL || '').trim(),
    webhookSecret: (process.env.EMAIL_WEBHOOK_SECRET || '').trim(),
    brevoApiKey: (process.env.BREVO_API_KEY || '').trim(),
    resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
    resendFrom: (process.env.RESEND_FROM || '').trim(),
  }
}

export function getActiveEmailTransport(): EmailTransportType {
  const cfg = getHttpsProviderConfig()
  if (cfg.webhookUrl) return 'webhook'
  if (cfg.brevoApiKey) return 'brevo'
  if (cfg.resendApiKey) return 'resend'
  const smtp = resolveSmtpConfig()
  const { transporter } = getSmtpTransporters(smtp)
  if (transporter && smtp.user && smtp.pass) return 'smtp'
  return 'none'
}

export function parseSenderAddress(rawFrom: string): { name: string; email: string } {
  const match = rawFrom.match(/^\s*"?([^"<]+?)"?\s*<([^>]+)>\s*$/)
  if (match) {
    return { name: match[1].trim() || 'EduTech SMS', email: match[2].trim() }
  }
  return { name: 'EduTech SMS', email: rawFrom.trim() }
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
  const smtp = resolveSmtpConfig()
  return {
    configured: transport !== 'none',
    transport,
    host: transport === 'smtp' ? smtp.host : `https (${transport})`,
    port: transport === 'smtp' ? smtp.configuredPort : 443,
    user: smtp.user ? smtp.user.replace(/^(..).*(@.*)$/, '$1***$2') : null,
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
  const smtp = resolveSmtpConfig()
  const { transporter, fallbackTransporter } = getSmtpTransporters(smtp)
  if (!transporter) {
    return { ok: false, error: 'No email transport configured (set BREVO_API_KEY, RESEND_API_KEY, EMAIL_WEBHOOK_URL, or SMTP_USER/SMTP_PASS)' }
  }
  try {
    await transporter.verify()
    return { ok: true, transport: 'smtp', portUsed: smtp.configuredPort }
  } catch (primaryErr) {
    const primaryMsg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr)
    if (fallbackTransporter && smtp.alternatePort) {
      try {
        await fallbackTransporter.verify()
        return { ok: true, transport: 'smtp', portUsed: smtp.alternatePort }
      } catch (fallbackErr) {
        const fbMsg = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr)
        return { ok: false, error: `${smtp.configuredPort}: ${primaryMsg} | ${smtp.alternatePort}: ${fbMsg}` }
      }
    }
    return { ok: false, error: primaryMsg }
  }
}

export type OtpEmailPurpose = 'login' | 'reset' | 'registration' | 'email_change' | 'password_change'

const OTP_EMAIL_COPY: Record<
  OtpEmailPurpose,
  { subject: string; heading: string; footer: string }
> = {
  login: {
    subject: 'EduTech SMS Login Verification Code',
    heading: 'Your login verification code is:',
    footer: 'This verification code expires in 10 minutes. If you did not request this login attempt, please secure your account immediately.',
  },
  reset: {
    subject: 'EduTech SMS Password Reset Verification Code',
    heading: 'Your password reset verification code is:',
    footer: 'This verification code expires in 10 minutes. If you did not request a password reset, you can safely ignore this email.',
  },
  registration: {
    subject: 'EduTech SMS Email Verification Code',
    heading: 'Your institution registration verification code is:',
    footer: 'Enter this verification code within 10 minutes to confirm your administrator email address.',
  },
  email_change: {
    subject: 'EduTech SMS Email Change Verification Code',
    heading: 'Your verification code to update your EduTech SMS email address is:',
    footer: 'Enter this verification code within 10 minutes to confirm your new email address.',
  },
  password_change: {
    subject: 'EduTech SMS Password Change Verification Code',
    heading: 'Your verification code to change your EduTech SMS password is:',
    footer: 'Enter this verification code within 10 minutes. If you did not request this change, secure your account immediately.',
  },
}

function renderSecurityEmailHtml(heading: string, bodyBlock: string, footer: string): string {
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
      <h2 style="color: #4f46e5; margin-top: 0; font-size: 20px;">EduTech SMS</h2>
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

async function sendViaHttpsProvider(mail: SendMailOptions, defaultFrom: string): Promise<{ sent: boolean; error?: string } | null> {
  const cfg = getHttpsProviderConfig()
  const toAddr = Array.isArray(mail.to) ? mail.to.map(String).join(', ') : String(mail.to || '')
  const subject = String(mail.subject || '')
  const text = String(mail.text || '')
  const html = String(mail.html || text)
  const effectiveFrom = String(mail.from || defaultFrom)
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
    const resendSender = cfg.resendFrom || (sender.email.endsWith('.local') ? 'EduTech SMS <onboarding@resend.dev>' : effectiveFrom)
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

  return null
}

async function sendMailWithFallback(mail: SendMailOptions): Promise<{ sent: boolean; error?: string }> {
  const smtp = resolveSmtpConfig()
  const mailWithFrom: SendMailOptions = mail.from ? mail : { ...mail, from: smtp.from }
  const { transporter, fallbackTransporter } = getSmtpTransporters(smtp)

  // Use HTTPS (port 443) API/webhook transport first if configured — Render Free tier blocks outbound SMTP 25/465/587.
  const httpsAttempt = await sendViaHttpsProvider(mailWithFrom, smtp.from)
  if (httpsAttempt) {
    if (httpsAttempt.sent || !transporter) {
      return httpsAttempt
    }
  }

  if (!transporter) {
    return {
      sent: false,
      error: 'No email transport configured (set BREVO_API_KEY, RESEND_API_KEY, EMAIL_WEBHOOK_URL, or SMTP_USER/SMTP_PASS)',
    }
  }

  // Attempt plan: primary port first, then the alternate port for Gmail.
  // Single-port providers get one retry on a freshly built transporter instead,
  // so a transient blip does not fail the whole verification challenge.
  const attempts: Array<{ port: number; send: () => Promise<unknown> }> = [
    { port: smtp.configuredPort, send: () => transporter.sendMail(mailWithFrom) },
  ]
  if (fallbackTransporter && smtp.alternatePort) {
    attempts.push({ port: smtp.alternatePort, send: () => fallbackTransporter.sendMail(mailWithFrom) })
  } else {
    attempts.push({ port: smtp.configuredPort, send: () => buildTransporter(smtp, smtp.configuredPort).sendMail(mailWithFrom) })
  }

  const errors: string[] = []
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i]
    try {
      await attempt.send()
      if (i > 0) console.log(`[mailer] Delivered via port ${attempt.port} after earlier failure`)
      return { sent: true }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      errors.push(`${attempt.port}: ${msg}`)
      console.error(`[mailer] Send attempt ${i + 1}/${attempts.length} (port ${attempt.port}) failed:`, msg)
      // Bad credentials / rejected message: the other port will fail the same way.
      if (!isTransientSmtpError(err)) break
    }
    if (i < attempts.length - 1) await sleep(RETRY_DELAY_MS)
  }

  const combined = errors.join(' | ')
  const timedOut = /timeout/i.test(combined)
  return {
    sent: false,
    error: timedOut
      ? `${combined} (Render Free tier blocks outbound SMTP ports 465/587 — set BREVO_API_KEY, RESEND_API_KEY, or EMAIL_WEBHOOK_URL over HTTPS 443)`
      : combined,
  }
}

/**
 * Send an OTP verification code and return delivery details (including failure reason if any).
 */
export async function sendOtpEmailDetailed(
  to: string,
  code: string,
  purpose: OtpEmailPurpose = 'login'
): Promise<{ sent: boolean; error?: string }> {
  const copy = OTP_EMAIL_COPY[purpose] || OTP_EMAIL_COPY.login
  const safeCode = code.replace(/[<>&"]/g, '')
  return sendMailWithFallback({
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

/**
 * Send an OTP verification code via email if SMTP is configured.
 * Returns true if sent, false otherwise.
 */
export async function sendOtpEmail(to: string, code: string, purpose: OtpEmailPurpose = 'login'): Promise<boolean> {
  const res = await sendOtpEmailDetailed(to, code, purpose)
  return res.sent
}

/**
 * Send a security alert email when an account password or email address changes.
 */
export async function sendSecurityNotificationEmail(
  to: string,
  event: 'password_changed' | 'email_changed',
  newEmail?: string
): Promise<boolean> {
  const subject =
    event === 'email_changed'
      ? 'EduTech SMS Security Notice: Email Address Updated'
      : 'EduTech SMS Security Notice: Password Updated'

  const heading =
    event === 'email_changed'
      ? `The email address on your EduTech SMS account was changed to ${newEmail || 'a new address'}.`
      : 'Your EduTech SMS account password has been updated successfully.'

  const footer = 'If you did not make this change, contact your administrator immediately.'

  const res = await sendMailWithFallback({
    to,
    subject,
    text: `${heading} ${footer}`,
    html: renderSecurityEmailHtml(
      heading.replace(/[<>&"]/g, ''),
      '',
      footer
    ),
  })
  return res.sent
}
