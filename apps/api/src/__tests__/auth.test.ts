import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getJwtSecret, signApiJwt, verifyApiJwt } from '../common/auth.guard.js';

const ORIGINAL_SECRET = process.env.JWT_SECRET;

describe('API JWT Auth', () => {
  beforeEach(() => {
    process.env.JWT_SECRET = 'test_secret_that_is_definitely_longer_than_32_chars';
  });

  afterEach(() => {
    if (ORIGINAL_SECRET === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = ORIGINAL_SECRET;
  });

  it('signs and verifies user JWT payload', async () => {
    const token = await signApiJwt({
      userId: 'user_123',
      email: 'student@goprep.uz',
      role: 'STUDENT',
    });
    const decoded = await verifyApiJwt(token);
    expect(decoded.userId).toBe('user_123');
    expect(decoded.email).toBe('student@goprep.uz');
    expect(decoded.role).toBe('STUDENT');
  });

  it('refuses to run without a JWT secret (no insecure fallback)', () => {
    delete process.env.JWT_SECRET;
    expect(() => getJwtSecret()).toThrow(/JWT_SECRET/);
  });

  it('rejects short and placeholder secrets', () => {
    process.env.JWT_SECRET = 'too_short';
    expect(() => getJwtSecret()).toThrow(/JWT_SECRET/);
    process.env.JWT_SECRET = 'replace_with_32_plus_char_jwt_secret';
    expect(() => getJwtSecret()).toThrow(/JWT_SECRET/);
  });

  it('rejects tokens signed with a different secret', async () => {
    const token = await signApiJwt({ userId: 'u1', email: 'a@b.uz', role: 'ADMIN' });
    process.env.JWT_SECRET = 'another_secret_that_is_also_longer_than_32_chars';
    await expect(verifyApiJwt(token)).rejects.toThrow();
  });
});
