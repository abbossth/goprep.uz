import { expect, test } from '@playwright/test';

const API_URL = process.env.E2E_API_URL || 'http://localhost:4000';

test.describe('GoPrep.uz M1 Core Flows', () => {
  test('redirects unauthenticated users from protected dashboard to auth', async ({ page }) => {
    await page.goto('/uz/dashboard');
    await page.waitForURL('**/uz/auth*');
    await expect(page.getByRole('button', { name: 'Hisob yaratish' })).toBeVisible();
  });

  test('sign-up -> onboarding -> writing result -> speaking upload -> reading band -> admin guard', async ({
    page,
    request,
  }) => {
    const uniqueEmail = `e2e_${Date.now()}@goprep.uz`;

    // 1. Sign up (cookie + CSRF issued)
    await page.goto('/uz/auth');
    await page.getByLabel('Ismingiz').fill('E2E Student');
    await page.getByLabel('Email').fill(uniqueEmail);
    await page.getByLabel('Parol').fill('StrongPass123!');
    await page.getByRole('button', { name: 'Hisob yaratish' }).click();

    // 2. Onboarding
    await page.waitForURL('**/uz/onboarding');
    await page.getByRole('button', { name: 'Saqlash va boshlash' }).click();
    await page.waitForURL('**/uz/dashboard');

    // 3. Writing submission -> Worker AI_FAKE=true -> Band 6.5 result
    await page.goto('/uz/writing');
    await expect(page.getByLabel('Savol (Prompt)')).not.toHaveValue('', { timeout: 10_000 });
    const sampleEssay = Array.from({ length: 40 })
      .map(() => 'Online university education offers flexibility for students across Uzbekistan.')
      .join(' ');
    await page.getByLabel('Insho matni (avtomatik saqlanadi)').fill(sampleEssay);
    await page.getByRole('button', { name: 'AI tekshiruvga yuborish' }).click();

    await expect(page.getByText('Writing Estimate: Band 6.5')).toBeVisible({
      timeout: 30_000,
    });

    // 4. Speaking fixture upload (presigned MinIO PUT -> BullMQ -> AI_FAKE=true -> Band 6.5)
    const loginRes = await request.post(`${API_URL}/auth/login`, {
      data: { email: uniqueEmail, password: 'StrongPass123!' },
    });
    expect(loginRes.ok()).toBeTruthy();
    const { token } = (await loginRes.json()) as { token: string };

    const fixtureAudio = Buffer.concat([
      Buffer.from('OggS_FAKE_SPEAKING_AUDIO_FIXTURE_BYTES_FOR_E2E_TESTING'),
      Buffer.alloc(256, 0x41),
    ]);
    const presignRes = await request.post(`${API_URL}/submissions/speaking/presign`, {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        mimeType: 'audio/ogg',
        fileSizeBytes: fixtureAudio.length,
        durationSeconds: 18,
      },
    });
    expect(presignRes.ok()).toBeTruthy();
    const { uploadUrl, objectKey } = (await presignRes.json()) as {
      uploadUrl: string;
      objectKey: string;
    };

    const putRes = await request.put(uploadUrl, {
      headers: { 'Content-Type': 'audio/ogg' },
      data: fixtureAudio,
    });
    expect(putRes.ok()).toBeTruthy();

    const spkSubmitRes = await request.post(`${API_URL}/submissions/speaking`, {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        part: 'PART_1',
        partLabel: 'PART_1_Q1',
        groupId: `e2e_spk_${Date.now()}`,
        questionPrompt: 'Do you prefer studying in the morning or late at night?',
        audioObjectKey: objectKey,
        audioMimeType: 'audio/ogg',
        durationSeconds: 18,
        feedbackLanguage: 'uz',
      },
    });
    expect(spkSubmitRes.status()).toBe(202);
    const { submissionId } = (await spkSubmitRes.json()) as { submissionId: string };

    let spkDone = false;
    for (let i = 0; i < 15; i += 1) {
      const checkRes = await request.get(`${API_URL}/submissions/${submissionId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = (await checkRes.json()) as {
        submission: { status: string; evaluation?: { overallBand: number } | null };
      };
      if (body.submission.status === 'DONE') {
        expect(body.submission.evaluation?.overallBand).toBe(6.5);
        spkDone = true;
        break;
      }
      await page.waitForTimeout(1000);
    }
    expect(spkDone).toBeTruthy();

    // 5. Reading practice test -> auto-graded Band
    await page.goto('/uz/practice?slug=sample-reading-silk-road-irrigation');
    await expect(page.getByText('Passage 1: Engineering Beneath Arid Plains')).toBeVisible();
    await page.getByRole('button', { name: 'Javoblarni tekshirish' }).click();
    await expect(page.getByText(/Band \d\.\d/)).toBeVisible({ timeout: 10_000 });

    // 6. Admin role guard rejects STUDENT
    const adminRes = await request.get(`${API_URL}/admin/overview`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(adminRes.status()).toBe(403);
  });
});
