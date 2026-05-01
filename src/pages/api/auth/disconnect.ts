import { items } from '@wix/data';
import { getInstanceId } from '../../../backend/auth';

export async function POST(): Promise<Response> {
  const instanceId = await getInstanceId();
  await items.remove('hubspot-tokens', instanceId);
  return new Response(null, { status: 204 });
}
