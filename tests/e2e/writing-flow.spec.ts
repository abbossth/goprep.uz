import { expect, test } from '@playwright/test';

test.describe('GoPrep.uz Student Flow', () => {
  test('sign-up -> onboarding -> writing submission flow', async ({ page }) => {
    const uniqueEmail = `e2e_${Date.now()}@goprep.uz`;

    await page.goto('/uz/auth');
    await page.getByLabel('Ismingiz').fill('E2E Student');
    await page.getByLabel('Email').fill(uniqueEmail);
    await page.getByLabel('Parol').fill('StrongPass123!');
    await page.getByRole('button', { name: 'Hisob yaratish' }).click();

    await page.waitForURL('**/uz/onboarding');
    await page.getByRole('button', { name: 'Saqlash va boshlash' }).click();

    await page.waitForURL('**/uz/dashboard');
    await page.goto('/uz/writing');

    const sampleEssay = Array.from({ length: 40 })
      .map(() => 'Online university education offers flexibility for students across Uzbekistan.')
      .join(' ');
    await page.getByLabel('Insho matni (avtomatik saqlanadi)').fill(sampleEssay);
    await page.getByRole('button', { name: 'AI tekshiruvga yuborish' }).click();

    await expect(page.getByText(/Status:|Tekshirilmoqda|Writing Estimate/i)).toBeVisible({
      timeout: 20_000,
    });
  });
});
