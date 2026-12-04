import { describe, expect, it } from 'vitest';
import { signApiJwt, verifyApiJwt } from '../common/auth.guard.js';

describe('API JWT Auth', () => {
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
});
