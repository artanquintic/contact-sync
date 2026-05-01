import { items } from '@wix/data';
import { exchangeCodeForTokens } from '../../backend/oauth';

export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');

  if (error) {
    return new Response(JSON.stringify({ success: false, error }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  if (!code) {
    return new Response(JSON.stringify({ success: false, error: 'No authorization code received' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const instanceId = url.searchParams.get('state');
  if (!instanceId) {
    return new Response(JSON.stringify({ success: false, error: 'Missing state parameter' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const redirectUri = url.searchParams.get('redirectUri');
  if (!redirectUri) {
    return new Response(JSON.stringify({ success: false, error: 'Missing redirectUri parameter' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  try {
    const tokens = await exchangeCodeForTokens(code, redirectUri);
    const expiresAt = new Date(Date.now() + tokens.expiresIn * 1000).toISOString();

    await items.save('hubspot-tokens', {
      _id: instanceId,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt
    });

    return new Response(JSON.stringify({ success: true }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    console.error('hubspot-callback error:', err);
    return new Response(
      JSON.stringify({ success: false, error: err instanceof Error ? err.message : 'unknown error' }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      }
    );
  }
}
