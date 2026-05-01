import { auth } from '@wix/essentials';
import { items } from '@wix/data';
import { contacts } from '@wix/crm';
import { HUBSPOT_CLIENT_SECRET } from 'astro:env/server';

const ECHO_WINDOW_MS = 10_000;
const MAX_ALLOWED_TIMESTAMP_MS = 300_000;

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

async function isRequestSignatureValid(req: Request, rawBody: string): Promise<boolean> {
  const { url, method, headers } = req;
  const signatureHeader = headers.get('x-hubspot-signature-v3');
  const timestampHeader = Number(headers.get('x-hubspot-request-timestamp') || 0);

  if (!(signatureHeader && timestampHeader)) return false;
  if (Date.now() - timestampHeader > MAX_ALLOWED_TIMESTAMP_MS) return false;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(HUBSPOT_CLIENT_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const rawString = `${method}${url}${rawBody}${timestampHeader}`;
  const signatureBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(rawString));
  const computedBase64 = btoa(String.fromCharCode(...new Uint8Array(signatureBuffer)));

  return constantTimeEqual(computedBase64, signatureHeader);
}

export async function POST(req: Request): Promise<Response> {
  try {
    const rawBody = await req.text();
    if (!(await isRequestSignatureValid(req, rawBody))) {
      return new Response('The request signature is invalid', { status: 400 });
    }

    const parsed = JSON.parse(rawBody);
    const events = Array.isArray(parsed) ? parsed : [parsed];

    for (const event of events) {
      const wixContact = await auth.elevate(items.query)('contact-id-map')
        .eq('hubspotContactId', event.objectId)
        .find()
        .then(results => results.items[0]);

      if (!wixContact) continue;

      if (wixContact.lastWixUpdateAt && typeof event.occurredAt === 'number') {
        const lastWixTs = new Date(wixContact.lastWixUpdateAt as string).getTime();
        if (event.occurredAt <= lastWixTs + ECHO_WINDOW_MS) continue;
      }

      const contact = await auth.elevate(contacts.getContact)(wixContact._id);
      if (!contact.revision) continue;

      let info = {};
      const key = event.propertyName;
      const value = event.propertyValue;
      switch (key) {
        case 'email':
          info = { emails: [{ email: value, primary: true }] };
          break;
        case 'firstname':
          info = { name: { first: value } };
          break;
        case 'lastname':
          info = { name: { last: value } };
          break;
        default:
          continue;
      }

      try {
        await auth.elevate(contacts.updateContact)(wixContact._id, info, contact.revision);
        await auth.elevate(items.update)('contact-id-map', {
          ...wixContact,
          lastHubspotUpdateAt: new Date().toISOString()
        });
      } catch (err) {
        await auth.elevate(items.save)('debug-log', {
          _id: `webhook-${Date.now()}`,
          message: err instanceof Error ? err.message : String(err),
          context: JSON.stringify({ event }, null, 2)
        });
      }
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    try {
      await auth.elevate(items.save)('debug-log', {
        _id: `webhook-error-${Date.now()}`,
        message: err instanceof Error ? err.message : String(err),
        context: 'POST /api/hubspot-webhook'
      });
    } catch {}
    return new Response('Something went wrong.', { status: 500 });
  }
}
