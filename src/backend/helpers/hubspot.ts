import { items } from '@wix/data';
import { auth } from '@wix/essentials';
import type { FieldMapping } from '../../types';
import type { contacts } from '@wix/crm';

const HUBSPOT_CONTACTS_URL = 'https://api.hubspot.com/crm/v3/objects/contacts';

export async function createHubspotContact(token: string, wixContactId: string, properties: Record<string, string>) {
  if (!properties.email) {
    throw new Error('Cannot upsert HubSpot contact without an email property');
  }

  const response = await fetch(`${HUBSPOT_CONTACTS_URL}/batch/upsert`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      inputs: [
        {
          idProperty: 'email',
          id: properties.email,
          properties
        }
      ]
    })
  });

  if (!response.ok) {
    throw new Error(`HubSpot upsert failed (${response.status}): ${await response.text()}`);
  }

  const data = await response.json();
  const hubspotContactId = data.results?.[0]?.id;
  if (!hubspotContactId) {
    throw new Error('HubSpot upsert succeeded but no contact ID was returned');
  }

  const existing = await auth.elevate(items.get)('contact-id-map', wixContactId);
  await auth.elevate(items.save)('contact-id-map', {
    ...(existing ?? {}),
    _id: wixContactId,
    wixContactId,
    hubspotContactId,
    lastWixUpdateAt: new Date().toISOString()
  });
}

export async function updateHubspotContact(
  token: string,
  wixContactId: string,
  hubspotContactId: string,
  properties: Record<string, string>
) {
  const response = await fetch(`${HUBSPOT_CONTACTS_URL}/${hubspotContactId}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ properties })
  });

  if (!response.ok) {
    throw new Error(`HubSpot update failed (${response.status}): ${await response.text()}`);
  }

  const existing = await auth.elevate(items.get)('contact-id-map', wixContactId);
  await auth.elevate(items.update)('contact-id-map', {
    ...existing,
    _id: wixContactId,
    lastWixUpdateAt: new Date().toISOString()
  });
}

export async function upsertHubspotContact(token: string, email: string, utms: Partial<Record<string, string>>) {
  const response = await fetch(`${HUBSPOT_CONTACTS_URL}/batch/upsert`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      inputs: [
        {
          idProperty: 'email',
          id: email,
          properties: { email, ...utms }
        }
      ]
    })
  });

  if (!response.ok) {
    throw new Error(`HubSpot upsert failed (${response.status}): ${await response.text()}`);
  }
}

export async function buildHubspotProperties(wixContactEntity: contacts.Contact): Promise<Record<string, string>> {
  const wixFieldExtractors: Record<string, (c: contacts.Contact) => string | undefined> = {
    email: c => c.primaryInfo?.email ?? undefined,
    firstName: c => c.info?.name?.first ?? undefined,
    lastName: c => c.info?.name?.last ?? undefined
  };

  const result = await auth.elevate(items.query)('field-mappings').find();
  const fieldMappings = result.items as unknown as FieldMapping[];
  if (fieldMappings.length === 0) {
    return {
      email: wixFieldExtractors.email(wixContactEntity) ?? '',
      firstname: wixFieldExtractors.firstName(wixContactEntity) ?? '',
      lastname: wixFieldExtractors.lastName(wixContactEntity) ?? ''
    };
  }

  const properties: Record<string, string> = {};
  for (const mapping of fieldMappings) {
    const value = wixFieldExtractors[mapping.wixField]?.(wixContactEntity);
    if (value) properties[mapping.hubspotProperty] = value;
  }

  return properties;
}
