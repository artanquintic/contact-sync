import { items } from '@wix/data';
import { HUBSPOT_CLIENT_ID, HUBSPOT_CLIENT_SECRET } from 'astro:env/server';
import { getInstanceId } from './auth';

const HUBSPOT_TOKEN_URL = 'https://api.hubspot.com/oauth/v1/token';

export function getClientId(): string {
  return HUBSPOT_CLIENT_ID;
}

export async function exchangeCodeForTokens(
  code: string,
  redirectUri: string
): Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> {
  const response = await fetch(HUBSPOT_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: HUBSPOT_CLIENT_ID,
      client_secret: HUBSPOT_CLIENT_SECRET,
      redirect_uri: redirectUri,
      code
    })
  });

  if (!response.ok) {
    throw new Error(`Token exchange failed: ${response.statusText}`);
  }

  const data = await response.json();
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in
  };
}

export async function getValidTokenWithRefresh(): Promise<string> {
  const instanceId = await getInstanceId();
  const record = await items.get('hubspot-tokens', instanceId);
  if (!record) {
    throw new Error('HubSpot is not connected for this site');
  }

  const isExpired = new Date(record.expiresAt as string).getTime() < Date.now() + 60 * 1000;
  if (!isExpired) {
    return record.accessToken as string;
  }

  const refreshed = await refreshAccessToken(record.refreshToken as string);
  const expiresAt = new Date(Date.now() + refreshed.expiresIn * 1000).toISOString();
  await items.save('hubspot-tokens', {
    _id: instanceId,
    accessToken: refreshed.accessToken,
    refreshToken: record.refreshToken,
    expiresAt
  });
  return refreshed.accessToken;
}

export async function refreshAccessToken(refreshToken: string): Promise<{ accessToken: string; expiresIn: number }> {
  const response = await fetch(HUBSPOT_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: HUBSPOT_CLIENT_ID,
      client_secret: HUBSPOT_CLIENT_SECRET,
      refresh_token: refreshToken
    })
  });

  if (!response.ok) {
    throw new Error(`Token refresh failed: ${response.statusText}`);
  }

  const data = await response.json();
  return {
    accessToken: data.access_token,
    expiresIn: data.expires_in
  };
}
