import { submissions } from '@wix/forms';
import { items } from '@wix/data';
import { auth } from '@wix/essentials';
import { getValidToken } from '../../../../backend/auth';
import { upsertHubspotContact } from '../../../../backend/helpers/hubspot';

const EMAIL_FIELD_KEY = 'email_2757';
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const;

export default submissions.onSubmissionCreated(async event => {
  try {
    const instanceId = (event as { metadata?: { instanceId?: string } })?.metadata?.instanceId;
    const entity = event.entity as { namespace?: string; submissions?: Record<string, unknown> };

    if (entity?.namespace !== 'wix.form_app.form') return;

    const fields = entity.submissions ?? {};
    const email = typeof fields[EMAIL_FIELD_KEY] === 'string' ? (fields[EMAIL_FIELD_KEY] as string) : undefined;
    if (!email) throw new Error('Submission has no email field');

    const utms: Record<string, string> = {};
    for (const key of UTM_KEYS) {
      const value = fields[key];
      if (typeof value === 'string' && value) utms[key] = value;
    }

    const token = await getValidToken(instanceId);
    await upsertHubspotContact(token, email, utms);
  } catch (err) {
    await auth.elevate(items.save)('debug-log', {
      _id: `submission-${Date.now()}`,
      message: err instanceof Error ? err.message : String(err),
      context: JSON.stringify({ event }, null, 2)
    });
    throw err;
  }
});
