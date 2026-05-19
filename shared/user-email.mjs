import { normalizeEmail } from './notify.mjs';

const AUTH_URL = process.env.AUTH_URL || 'http://localhost:3001';

/** Email utilisateur : indice explicite, sinon lookup auth-service par userId. */
export async function resolveUserEmail(userId, hint) {
  const fromHint = normalizeEmail(hint);
  if (fromHint && fromHint !== 'system@localhost') return fromHint;
  if (!userId) return '';
  for (let i = 0; i < 5; i++) {
    try {
      const res = await fetch(`${AUTH_URL}/internal/users/${encodeURIComponent(userId)}/email`);
      if (res.ok) {
        const data = await res.json();
        const email = normalizeEmail(data.email);
        if (email) return email;
      }
    } catch {
      /* auth pas encore prêt */
    }
    await new Promise((r) => setTimeout(r, 400 * (i + 1)));
  }
  return '';
}
