import nodemailer, { type Transporter } from 'nodemailer'

const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim()
const port = Number(process.env.SMTP_PORT) || 465
const secure = port === 465
const user = (process.env.SMTP_USER || process.env.GMAIL_USER || '').trim()
const pass = (process.env.SMTP_PASS || process.env.GMAIL_PASS || process.env.GMAIL_APP_PASSWORD || '').trim()
const from = (process.env.SMTP_FROM || user || 'EduTech Security <noreply@edutech.local>').trim()

let transporter: Transporter | null = null

if (user && pass) {
  try {
    transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
    })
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
    port,
    user: user ? user.replace(/^(..).*(@.*)$/, '$1***$2') : null,
  }
}

export async function verifySmtpConnection(): Promise<{ ok: boolean; error?: string }> {
  if (!transporter) {
    return { ok: false, error: 'SMTP_USER / SMTP_PASS not configured' }
  }
  try {
    await transporter.verify()
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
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

/**
 * Send an OTP verification code via email if SMTP is configured.
 * Returns true if sent, false otherwise.
 */
export async function sendOtpEmail(to: string, code: string, purpose: OtpEmailPurpose = 'login'): Promise<boolean> {
  if (!transporter) {
    return false
  }

  const copy = OTP_EMAIL_COPY[purpose] || OTP_EMAIL_COPY.login
  const safeCode = code.replace(/[<>&"]/g, '')

  try {
    await transporter.sendMail({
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
    return true
  } catch (err) {
    console.error('[mailer] Failed to send verification email:', err instanceof Error ? err.message : err)
    return false
  }
}

/**
 * Send a security alert email when an account password or email address changes.
 */
export async function sendSecurityNotificationEmail(
  to: string,
  event: 'password_changed' | 'email_changed',
  newEmail?: string
): Promise<boolean> {
  if (!transporter) {
    return false
  }

  const subject =
    event === 'email_changed'
      ? 'EduTech SMS Security Notice: Email Address Updated'
      : 'EduTech SMS Security Notice: Password Updated'

  const heading =
    event === 'email_changed'
      ? `The email address on your EduTech SMS account was changed to ${newEmail || 'a new address'}.`
      : 'Your EduTech SMS account password has been updated successfully.'

  const footer = 'If you did not make this change, contact your administrator immediately.'

  try {
    await transporter.sendMail({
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
    return true
  } catch (err) {
    console.error('[mailer] Failed to send security notification:', err instanceof Error ? err.message : err)
    return false
  }
}
