import 'server-only';
import { createHmac } from 'node:crypto';

// Every CRM endpoint for Zhezhemon is signed with the same shared secret.
const SECRET = process.env.ZHEZHEMON_WEBHOOK_SECRET;
const TIMEOUT_MS = 5000;

export const erpConfigured = (url: string | undefined): url is string => !!url && !!SECRET;

/** Signed POST to the CRM; throws on anything but a 2xx JSON answer. */
export async function postToErp(url: string, payload: unknown): Promise<unknown> {
  if (!SECRET) throw new Error('erp_not_configured');
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', SECRET).update(`${timestamp}.${body}`).digest('hex');
  const res = await fetch(url, {
    method: 'POST', body, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'content-type': 'application/json', 'x-webhook-timestamp': timestamp, 'x-webhook-signature': signature },
  });
  if (!res.ok) throw new Error(`erp_${res.status}`);
  return res.json();
}
