import { auth } from '@wix/essentials';
import { HUBSPOT_AUTH_URL, HUBSPOT_SCOPES } from '../../../backend/auth';
import { getClientId } from '../../../backend/oauth';

export async function GET(req: Request): Promise<Response> {
  const redirectUri = new URL(req.url).searchParams.get('redirectUri');
  if (!redirectUri) {
    return new Response('Missing redirectUri', { status: 400 });
  }

  const tokenInfo = await auth.getTokenInfo();
  const params = new URLSearchParams({
    client_id: getClientId(),
    redirect_uri: redirectUri,
    scope: HUBSPOT_SCOPES,
    response_type: 'code',
    state: tokenInfo.instanceId ?? ''
  });

  return new Response(JSON.stringify({ url: `${HUBSPOT_AUTH_URL}?${params.toString()}` }), {
    headers: { 'Content-Type': 'application/json' }
  });
}
