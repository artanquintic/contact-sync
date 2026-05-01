import { items } from '@wix/data';
import type { FieldMapping } from '../../types';

export async function GET(): Promise<Response> {
  try {
    const fieldMappings = await items.query('field-mappings')
      .find()
      .then(results => results.items);
    return new Response(JSON.stringify(fieldMappings, null, 2), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

export async function POST({ request }: { request: Request }): Promise<Response> {
  try {
    const body = await request.json();
    if (!body.mappings) {
      return new Response('No mappings provided.', { status: 400 });
    }
    // clear field mappings then save new ones
    const existing = await items.query('field-mappings').find();
    if (existing.items.length > 0) {
      await Promise.all(existing.items.map(item => items.remove('field-mappings', item._id as string)));
    }

    await Promise.all(
      body.mappings.map((mapping: FieldMapping) => items.save('field-mappings', mapping))
    );

    return new Response(JSON.stringify({ success: true }), {
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}
