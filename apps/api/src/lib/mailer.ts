import nodemailer, { type Transporter, type TransportOptions, type SendMailOptions } from 'nodemailer'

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

function buildTransporter(targetPort: number): Transporter {
  return nodemailer.createTransport({
    host,
    port: targetPort,
    secure: targetPort === 465,
    ...(targetPort === 587 ? { requireTLS: true } : {}),
    auth: { user, pass },
    // Force IPv4: cloud hosts (e.g. Render) frequently blackhole outbound IPv6 causing 8s+ stalls on Gmail AAAA records.
    family: 4,
    connectionTimeout: 6000,
    greetingTimeout: 6000,
    socketTimeout: 8000,
  } as TransportOptions)
}

let transporter: Transporter | null = null
let fallbackTransporter: Transporter | null = null
const alternatePort = configuredPort === 465 ? 587 : configuredPort === 587 ? 465 : null

if (user && pass) {
  try {
    transporter = buildTransporter(configuredPort)
    if (alternatePort && host.includes('gmail')) {
      fallbackTransporter = buildTransporter(alternatePort)
    }
  } catch (err) {
    console.warn('[mailer] Failed to initialize nodemailer transporter:', err)
  }
}

export function isSmtpConfigured(): boolean {
  return Boolean(transporter && user && pass)
}

export function getSmtpStatus(): { configured: boolean; host: string; port: number; user: string | null } {
  return {
    configured: isSmtpConfigured(),
    host,
    port: configuredPort,
    user: user ? user.replace(/^(..).*(@.*)$/, '$1***$2') : null,
  }
}

export async function verifySmtpConnection(): Promise<{ ok: boolean; portUsed?: number; error?: string }> {
  if (!transporter) {
    return { ok: false, error: 'SMTP_USER / SMTP_PASS not configured' }
  }
  try {
    await transporter.verify()
    return { ok: true, portUsed: configuredPort }
  } catch (primaryErr) {
    const primaryMsg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr)
    if (fallbackTransporter && alternatePort) {
      try {
        await fallbackTransporter.verify()
        return { ok: true, portUsed: alternatePort }
      } catch (fallbackErr) {
        const fbMsg = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr)
        return { ok: false, error: `${configuredPort}: ${primaryMsg} | ${alternatePort}: ${fbMsg}` }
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

async function sendMailWithFallback(mail: SendMailOptions): Promise<{ sent: boolean; error?: string }> {
  if (!transporter) {
    return { sent: false, error: 'SMTP_USER / SMTP_PASS not configured on server' }
  }
  try {
    await transporter.sendMail(mail)
    return { sent: true }
  } catch (primaryErr) {
    const primaryMsg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr)
    if (fallbackTransporter && alternatePort) {
      try {
        await fallbackTransporter.sendMail(mail)
        return { sent: true }
      } catch (fallbackErr) {
        const fbMsg = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr)
        console.error('[mailer] Primary & fallback SMTP failed:', primaryMsg, '|', fbMsg)
        return { sent: false, error: `${configuredPort}: ${primaryMsg} | ${alternatePort}: ${fbMsg}` }
      }
    }
    console.error('[mailer] Failed to send email:', primaryMsg)
    return { sent: false, error: primaryMsg }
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
    from,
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
    from,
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
