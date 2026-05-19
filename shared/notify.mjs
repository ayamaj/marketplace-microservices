/**
 * Envoi fiable d'une notification au notification-service (REST).
 */
const NOTIFICATION_URL = process.env.NOTIFICATION_URL || 'http://localhost:3005';

export function normalizeEmail(email) {
  return String(email || 'system@localhost').trim().toLowerCase();
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function sendNotification(type, payload, recipientEmail, retries = 8) {
  const recipient = normalizeEmail(recipientEmail);
  const body = JSON.stringify({ type, payload: payload || {}, recipient });

  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(`${NOTIFICATION_URL}/notifications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
      if (res.ok) return true;
      const text = await res.text();
      console.warn(`[notify] ${type} -> ${recipient} HTTP ${res.status}: ${text}`);
    } catch (e) {
      console.warn(`[notify] ${type} -> ${recipient} (${i + 1}/${retries}):`, e.message);
    }
    await sleep(400 * (i + 1));
  }
  return false;
}

export async function fetchNotifications(recipientEmail, limit = 50) {
  const recipient = normalizeEmail(recipientEmail);
  if (!recipient || recipient === 'system@localhost') {
    return [];
  }
  const q = `?recipient=${encodeURIComponent(recipient)}&limit=${limit}`;
  const res = await fetch(`${NOTIFICATION_URL}/notifications${q}`);
  if (!res.ok) {
    throw new Error(`notifications HTTP ${res.status}`);
  }
  return res.json();
}
