import { auth } from '@wix/essentials';
import { items } from '@wix/data';

export const HUBSPOT_AUTH_URL = 'https://app.hubspot.com/oauth/authorize';
export const HUBSPOT_SCOPES = ['crm.objects.contacts.read', 'crm.objects.contacts.write', 'forms'].join(' ');

export async function getInstanceId(): Promise<string> {
  const tokenInfo = await auth.getTokenInfo();
  if (!tokenInfo.instanceId) {
    throw new Error('App instance ID unavailable — app may not be installed correctly');
  }
  return tokenInfo.instanceId;
}

// NOTE: This getter does NOT auto-refresh expired tokens. It is safe to import
// from event extensions, which can't import `astro:env/server`. API routes that
// need refresh-on-expiry should use `getValidTokenWithRefresh` from `oauth.ts`.
export async function getValidToken(instanceId?: string): Promise<string> {
  const id = instanceId ?? (await getInstanceId());
  const record = await auth.elevate(items.get)('hubspot-tokens', id);
  if (!record) {
    throw new Error('HubSpot is not connected for this site');
  }
  return record.accessToken as string;
}
