/** Localized transactional emails (uz default, ru, en). Each has a plain-text and an HTML part. */

export type EmailLocale = 'uz' | 'ru' | 'en';

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

interface EmailCopy {
  subject: string;
  heading: string;
  body: string;
  button: string;
  footnote: string;
}

const VERIFY_COPY: Record<EmailLocale, EmailCopy> = {
  uz: {
    subject: 'GoPrep.uz: emailingizni tasdiqlang',
    heading: 'Xush kelibsiz!',
    body: 'GoPrep.uz hisobingizni faollashtirish uchun email manzilingizni tasdiqlang.',
    button: 'Emailni tasdiqlash',
    footnote:
      'Havola 24 soat amal qiladi. Agar siz ro‘yxatdan o‘tmagan bo‘lsangiz, bu xatni e’tiborsiz qoldiring.',
  },
  ru: {
    subject: 'GoPrep.uz: подтвердите email',
    heading: 'Добро пожаловать!',
    body: 'Подтвердите адрес электронной почты, чтобы активировать аккаунт GoPrep.uz.',
    button: 'Подтвердить email',
    footnote:
      'Ссылка действует 24 часа. Если вы не регистрировались, просто проигнорируйте это письмо.',
  },
  en: {
    subject: 'GoPrep.uz: verify your email',
    heading: 'Welcome!',
    body: 'Please confirm your email address to activate your GoPrep.uz account.',
    button: 'Verify email',
    footnote: 'This link is valid for 24 hours. If you did not sign up, you can ignore this email.',
  },
};

const RESET_COPY: Record<EmailLocale, EmailCopy> = {
  uz: {
    subject: 'GoPrep.uz: parolni tiklash',
    heading: 'Parolni tiklash',
    body: 'Hisobingiz uchun parolni tiklash so‘raldi. Yangi parol o‘rnatish uchun tugmani bosing.',
    button: 'Yangi parol o‘rnatish',
    footnote:
      'Havola 30 daqiqa amal qiladi. Agar buni siz so‘ramagan bo‘lsangiz, parolingiz o‘zgarmaydi.',
  },
  ru: {
    subject: 'GoPrep.uz: восстановление пароля',
    heading: 'Восстановление пароля',
    body: 'Для вашего аккаунта запрошен сброс пароля. Нажмите кнопку, чтобы задать новый пароль.',
    button: 'Задать новый пароль',
    footnote: 'Ссылка действует 30 минут. Если вы этого не запрашивали, пароль останется прежним.',
  },
  en: {
    subject: 'GoPrep.uz: reset your password',
    heading: 'Reset your password',
    body: 'A password reset was requested for your account. Click the button to choose a new password.',
    button: 'Set a new password',
    footnote:
      'This link is valid for 30 minutes. If you did not request it, your password stays the same.',
  },
};

function normalizeLocale(locale: string | null | undefined): EmailLocale {
  return locale === 'ru' || locale === 'en' ? locale : 'uz';
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function render(copy: EmailCopy, actionUrl: string): RenderedEmail {
  const url = escapeHtml(actionUrl);
  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px;">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;padding:32px;">
          <tr><td style="font-size:20px;font-weight:700;color:#0d9488;padding-bottom:16px;">GoPrep.uz</td></tr>
          <tr><td style="font-size:22px;font-weight:700;padding-bottom:12px;">${escapeHtml(copy.heading)}</td></tr>
          <tr><td style="font-size:15px;line-height:1.6;padding-bottom:24px;">${escapeHtml(copy.body)}</td></tr>
          <tr><td style="padding-bottom:24px;">
            <a href="${url}" style="display:inline-block;background:#0d9488;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px;">${escapeHtml(copy.button)}</a>
          </td></tr>
          <tr><td style="font-size:12px;line-height:1.6;color:#64748b;padding-bottom:12px;">${escapeHtml(copy.footnote)}</td></tr>
          <tr><td style="font-size:12px;line-height:1.6;color:#64748b;word-break:break-all;"><a href="${url}" style="color:#0d9488;">${url}</a></td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
  const text = `${copy.heading}\n\n${copy.body}\n\n${copy.button}: ${actionUrl}\n\n${copy.footnote}\n\nGoPrep.uz`;
  return { subject: copy.subject, text, html };
}

export function renderVerifyEmail(
  locale: string | null | undefined,
  actionUrl: string,
): RenderedEmail {
  return render(VERIFY_COPY[normalizeLocale(locale)], actionUrl);
}

export function renderResetEmail(
  locale: string | null | undefined,
  actionUrl: string,
): RenderedEmail {
  return render(RESET_COPY[normalizeLocale(locale)], actionUrl);
}
