import { contacts } from '@wix/crm';
import { items } from '@wix/data';
import { auth } from '@wix/essentials';
import { getValidToken } from '../../../../backend/auth';
import { buildHubspotProperties, createHubspotContact } from '../../../../backend/helpers/hubspot';

export default contacts.onContactCreated(async event => {
  try {
    const instanceId = (event as { metadata?: { instanceId?: string } })?.metadata?.instanceId;
    const token = await getValidToken(instanceId);
    const wixContactId = event.entity?._id;
    const email = event.entity.primaryInfo?.email;

    if (!wixContactId) throw new Error('Missing Wix Contact ID');
    if (!email) throw new Error('Missing Email');

    const properties = await buildHubspotProperties(event.entity);
    await createHubspotContact(token, wixContactId, properties);
  } catch (err) {
    await auth.elevate(items.save)('debug-log', {
      _id: `created-${Date.now()}`,
      message: err instanceof Error ? err.message : String(err),
      context: JSON.stringify({ event }, null, 2)
    });
    throw err;
  }
});
