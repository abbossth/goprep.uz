import { ForbiddenException } from '@nestjs/common';
import { isAdminOnlyPersona, type TutorPersona } from '@goprep/shared';
import type { AuthUserPayload } from './auth.guard.js';

/** The 18+ persona is for admins only; everyone else gets a 403, whatever the UI sends. */
export function assertPersonaAllowed(persona: TutorPersona, user: AuthUserPayload): void {
  if (isAdminOnlyPersona(persona) && user.role !== 'ADMIN') {
    throw new ForbiddenException({ code: 'PERSONA_FORBIDDEN', message: 'Persona not available' });
  }
}
