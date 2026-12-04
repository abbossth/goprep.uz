import { Injectable, Logger } from '@nestjs/common';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailTransport {
  send(message: EmailMessage): Promise<void>;
}

@Injectable()
export class ConsoleEmailTransport implements EmailTransport {
  private readonly logger = new Logger(ConsoleEmailTransport.name);

  async send(message: EmailMessage): Promise<void> {
    const provider = process.env.EMAIL_PROVIDER || 'console';
    // Never log secrets in production; in dev console mode, print target & subject only,
    // plus reset/verification URL in non-production for local testing.
    if (process.env.NODE_ENV === 'production' && provider !== 'console') {
      throw new Error(`Email provider "${provider}" is not yet configured`);
    }
    this.logger.log(
      `[Email:${provider}] to=${message.to} subject="${message.subject}"${
        process.env.NODE_ENV !== 'production' ? ` body=${message.text}` : ''
      }`,
    );
  }
}
