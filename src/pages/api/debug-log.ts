import { items } from '@wix/data';

export async function GET(): Promise<Response> {
  const result = await items.query('debug-log').descending('_createdDate').limit(10).find();
  return new Response(JSON.stringify(result.items, null, 2), {
    headers: { 'Content-Type': 'application/json' }
  });
}
