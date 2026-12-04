import { Injectable, Logger } from '@nestjs/common';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Resend de-duplicates sends that share a key for 24 h, so a retried request never mails twice. */
  idempotencyKey?: string;
}

export interface EmailTransport {
  send(message: EmailMessage): Promise<void>;
}

const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const RESEND_TIMEOUT_MS = 10_000;

type EmailProvider = 'resend' | 'console';

function resolveProvider(): EmailProvider {
  const configured = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  if (configured === 'console') return 'console';
  if (configured === 'resend') return 'resend';
  // Unset: use Resend whenever its key is present (the Vercel Marketplace integration injects it).
  return process.env.RESEND_API_KEY ? 'resend' : 'console';
}

/**
 * Sends transactional email through Resend, or logs it in local development.
 *
 * The console provider never logs the message body in production: it holds one-time
 * verification and password-reset tokens.
 */
@Injectable()
export class EmailService implements EmailTransport {
  private readonly logger = new Logger(EmailService.name);

  async send(message: EmailMessage): Promise<void> {
    const provider = resolveProvider();
    if (provider === 'resend') {
      await this.sendWithResend(message);
      return;
    }

    if (process.env.NODE_ENV === 'production') {
      this.logger.warn(
        `[Email:console] not delivered (no email provider configured): subject="${message.subject}"`,
      );
      return;
    }
    this.logger.log(
      `[Email:console] to=${message.to} subject="${message.subject}" body=${message.text}`,
    );
  }

  private async sendWithResend(message: EmailMessage): Promise<void> {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      throw new Error('EMAIL_PROVIDER=resend but RESEND_API_KEY is not set');
    }
    const from = process.env.EMAIL_FROM || 'GoPrep.uz <noreply@goprep.uz>';

    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    };
    if (message.idempotencyKey) headers['Idempotency-Key'] = message.idempotencyKey;

    const res = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        ...(message.html ? { html: message.html } : {}),
      }),
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    });

    if (!res.ok) {
      // Resend's error body names the problem (e.g. unverified domain) and never echoes the key.
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      throw new Error(`Resend rejected the email (HTTP ${res.status}): ${detail}`);
    }
  }
}
