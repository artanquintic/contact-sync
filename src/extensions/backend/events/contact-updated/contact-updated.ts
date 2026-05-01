import { contacts } from '@wix/crm';
import { items } from '@wix/data';
import { auth } from '@wix/essentials';
import { getValidToken } from '../../../../backend/auth';
import {
  buildHubspotProperties,
  createHubspotContact,
  updateHubspotContact
} from '../../../../backend/helpers/hubspot';

const RELEVANT_PREFIXES = ['info.name', 'info.emails', 'primaryInfo.email'];
const ECHO_WINDOW_MS = 10_000;

export default contacts.onContactUpdated(async event => {
  try {
    const modifiedFields = (event as { modifiedFields?: Record<string, unknown> }).modifiedFields;
    if (modifiedFields && Object.keys(modifiedFields).length > 0) {
      const hasRelevantChange = Object.keys(modifiedFields).some(key =>
        RELEVANT_PREFIXES.some(prefix => key.startsWith(prefix))
      );
      if (!hasRelevantChange) return;
    }

    const instanceId = (event as { metadata?: { instanceId?: string } })?.metadata?.instanceId;
    const token = await getValidToken(instanceId);
    const wixContactId = event?.entity?._id;
    const email = event?.entity?.primaryInfo?.email;

    if (!wixContactId) throw new Error('Missing Wix Contact ID');
    if (!email) throw new Error('Missing Email');

    const record = await auth.elevate(items.get)('contact-id-map', wixContactId);

    if (record?.lastHubspotUpdateAt && event.entity._updatedDate) {
      const wixTs = new Date(event.entity._updatedDate as unknown as string).getTime();
      const lastHubspotTs = new Date(record.lastHubspotUpdateAt as string).getTime();
      if (wixTs <= lastHubspotTs + ECHO_WINDOW_MS) return;
    }

    const properties = await buildHubspotProperties(event.entity);
    if (record) {
      await updateHubspotContact(token, wixContactId, record.hubspotContactId as string, properties);
    } else {
      await createHubspotContact(token, wixContactId, properties);
    }
  } catch (err) {
    await auth.elevate(items.save)('debug-log', {
      _id: `updated-${Date.now()}`,
      message: err instanceof Error ? err.message : String(err),
      context: JSON.stringify({ event }, null, 2)
    });
    throw err;
  }
});
