import { getValidTokenWithRefresh } from '../../backend/oauth';

export async function GET(): Promise<Response> {
  try {
    const token = await getValidTokenWithRefresh();
    const response = await fetch('https://api.hubspot.com/crm/v3/properties/contacts', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });

    if (!response.ok) {
      throw new Error(`Fetch Failed: ${response.statusText}`);
    }

    const data = await response.text();
    return new Response(data, {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}
