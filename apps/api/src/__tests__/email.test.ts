import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import { EmailService } from '../modules/auth/email.transport.js';
import { renderResetEmail, renderVerifyEmail } from '../modules/auth/email.templates.js';

const ENV_KEYS = ['EMAIL_PROVIDER', 'RESEND_API_KEY', 'EMAIL_FROM', 'NODE_ENV'] as const;

describe('EmailService', () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const k of ENV_KEYS) saved[k] = process.env[k];
    for (const k of ENV_KEYS) delete process.env[k];
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends through Resend when RESEND_API_KEY is set', async () => {
    process.env.RESEND_API_KEY = 're_test_key';
    process.env.EMAIL_FROM = 'GoPrep.uz <noreply@example.com>';
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"id":"x"}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await new EmailService().send({
      to: 'student@example.com',
      subject: 'Hi',
      text: 'plain',
      html: '<p>html</p>',
      idempotencyKey: 'verify-u1',
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers.Authorization).toBe('Bearer re_test_key');
    expect(init.headers['Idempotency-Key']).toBe('verify-u1');
    expect(JSON.parse(init.body)).toEqual({
      from: 'GoPrep.uz <noreply@example.com>',
      to: ['student@example.com'],
      subject: 'Hi',
      text: 'plain',
      html: '<p>html</p>',
    });
  });

  it('throws with the HTTP status when Resend rejects the email', async () => {
    process.env.RESEND_API_KEY = 're_test_key';
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(new Response('{"message":"domain is not verified"}', { status: 403 })),
    );

    await expect(
      new EmailService().send({ to: 'a@example.com', subject: 's', text: 't' }),
    ).rejects.toThrow(/HTTP 403.*domain is not verified/);
  });

  it('uses the console provider without a key and never logs the body in production', async () => {
    process.env.NODE_ENV = 'production';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

    await new EmailService().send({ to: 'a@example.com', subject: 'Reset', text: 'secret-token' });

    expect(fetchMock).not.toHaveBeenCalled();
    const logged = [...warn.mock.calls, ...log.mock.calls].flat().join(' ');
    expect(logged).not.toContain('secret-token');
    expect(logged).not.toContain('a@example.com');
  });

  it('honours EMAIL_PROVIDER=console even when a key is present', async () => {
    process.env.EMAIL_PROVIDER = 'console';
    process.env.RESEND_API_KEY = 're_test_key';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

    await new EmailService().send({ to: 'a@example.com', subject: 's', text: 't' });

    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('email templates', () => {
  it('localizes subjects and falls back to Uzbek', () => {
    expect(renderVerifyEmail('ru', 'https://x/ru').subject).toContain('подтвердите');
    expect(renderResetEmail('en', 'https://x/en').subject).toContain('reset');
    expect(renderVerifyEmail('de', 'https://x').subject).toBe(
      renderVerifyEmail('uz', 'https://x').subject,
    );
  });

  it('puts the action link in both parts and escapes it in HTML', () => {
    const url = 'https://goprep.uz/uz/auth?resetToken=abc"><script>';
    const mail = renderResetEmail('uz', url);
    expect(mail.text).toContain(url);
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('resetToken=abc&quot;&gt;&lt;script&gt;');
  });
});
