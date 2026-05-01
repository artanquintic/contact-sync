import { items } from '@wix/data';
import { getInstanceId } from '../../../backend/auth';

export async function GET(): Promise<Response> {
  try {
    const instanceId = await getInstanceId();
    const record = await items.get('hubspot-tokens', instanceId);
    return new Response(JSON.stringify({ connected: !!record }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch {
    return new Response(JSON.stringify({ connected: false }), {
      headers: { 'Content-Type': 'application/json' }
    });
  }
}
