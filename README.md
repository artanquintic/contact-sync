# Contact Sync — Wix × HubSpot

A Wix CLI app that integrates a Wix dashboard with HubSpot CRM. Built as a full-stack assessment for App Market / VAme.

## Features

- **Bi-directional contact sync.** Wix contacts (created or updated) propagate to HubSpot, and HubSpot property changes (`email`, `firstname`, `lastname`) propagate back to Wix.
- **OAuth 2.0.** Site owner connects/disconnects HubSpot from the dashboard. Tokens are stored per app instance.
- **Field Mapping UI.** Site owner can map Wix contact fields (`Email`, `First Name`, `Last Name`) to arbitrary HubSpot contact properties.
- **Form submission → HubSpot lead capture.** When a Wix Form is submitted, the contact is upserted into HubSpot with email + UTM parameters (`utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`) extracted from URL query parameters.
- **Conflict resolution.** Last-update-wins by timestamp on each side. Each `contact-id-map` row tracks `lastWixUpdateAt` and `lastHubspotUpdateAt`; updates within a 10-second window of the opposite side's last sync are treated as echoes and skipped.
- **Site-owner error visibility.** A "View Errors" button on the dashboard surfaces the most recent failures from a `debug-log` collection.

## API Plan

### Feature #1 — Bi-directional contact sync

**Wix triggers (push, no polling):**
- `@wix/crm` → `contacts.onContactCreated` and `contacts.onContactUpdated` event extensions. Fire in real time when a Wix contact is created or modified, regardless of source (dashboard edit, form submission, import, etc.). Chosen over polling because Wix already exposes a first-class event channel for contact changes; polling would add latency and unnecessary load.

**HubSpot APIs (outbound, Wix → HubSpot):**
- **CRM Contacts API — `POST /crm/v3/objects/contacts/batch/upsert`** (with `idProperty: "email"`). Used for both create and update from `onContactCreated` and as a fallback in `onContactUpdated` when no Wix-to-HubSpot ID mapping exists yet. The batch endpoint is the only HubSpot endpoint that supports upsert by `email`; the single-record `/upsert` path does not exist.
- **CRM Contacts API — `PATCH /crm/v3/objects/contacts/{contactId}`**. Used by `updateHubspotContact` when we already know the HubSpot contact ID (from `contact-id-map`). Cheaper than another batch upsert and avoids the email-as-idProperty restrictions.
- **CRM Properties API — `GET /crm/v3/properties/contacts`**. Used by the dashboard's Field Mapping UI to populate the HubSpot-side dropdown so the site owner can target any contact property the account exposes, including custom ones.
- **OAuth API — `POST /oauth/v1/token`**. Standard authorization-code exchange and refresh-token grant. Per-instance tokens are stored in the `hubspot-tokens` collection.

**HubSpot APIs (inbound, HubSpot → Wix):**
- **Webhooks API — `contact.propertyChange` subscriptions** for `email`, `firstname`, `lastname`. Configured as code in [hubspot/src/app/webhooks/webhook-hsmeta.json](hubspot/src/app/webhooks/webhook-hsmeta.json). Chosen over polling because HubSpot delivers property changes within seconds, signed with HMAC-SHA256 against the app's client secret, and webhooks scale better than periodically scanning HubSpot for diffs.
- The receiving Wix endpoint at [src/pages/api/hubspot-webhook.ts](src/pages/api/hubspot-webhook.ts) verifies the signature, applies the change to Wix via `@wix/crm` `contacts.updateContact`, and updates `lastHubspotUpdateAt` for echo prevention.

### Feature #2 — Form submission → HubSpot lead capture

**Wix triggers:**
- `@wix/forms` → `submissions.onSubmissionCreated` event extension. Fires for every Wix Forms submission. Same reasoning as Feature #1: real-time push beats polling, and Wix's Forms API is the canonical event source.
- **Velo `wix-location.query`** (frontend, page-level) reads the URL query string. Combined with **`$w('#wixForms1').setFieldValues()`** (Wix Forms V2 element API), it pre-populates UTM fields before the visitor submits. This compensates for the fact that Wix Forms doesn't natively support hidden fields populated from URL parameters.

**HubSpot APIs:**
- **CRM Contacts API — `POST /crm/v3/objects/contacts/batch/upsert`** with `idProperty: "email"`. Same endpoint as Feature #1 because the use case is identical: create-or-update a contact identified by email, attaching UTM properties as part of the same call. Re-submissions from the same email merge instead of duplicating.
- **HubSpot custom contact properties** (`utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`) must be pre-created in the account so the upsert payload is accepted.

### Notes on alternatives considered

- **Polling instead of webhooks (HubSpot → Wix).** Would have worked but at higher latency and more API quota cost, and would have required durable cursor state. Rejected unless webhook delivery proves unreliable.
- **HubSpot's batch endpoints for outbound** (multiple Wix contacts per call). Worth doing if throughput became a concern; for an event-driven app where each event handles one contact, the marginal benefit didn't justify the buffering complexity.
- **Single-record `POST /crm/v3/objects/contacts`.** Initially used for `createHubspotContact`, but caused 409 conflicts when the same contact was upserted moments earlier by the form-submission flow. Replaced with the batch upsert for idempotency.

## Architecture

### Wix side ([src/](src/))

- **Astro + Cloudflare Workers adapter**, deployed via `wix release`.
- **Dashboard extension** — connect/disconnect UI, field mapping, View Errors button. See [src/extensions/dashboard/pages/my-page](src/extensions/dashboard/pages/my-page).
- **Event extensions** ([src/extensions/backend/events](src/extensions/backend/events)):
  - `contact-created` / `contact-updated` — push Wix contact changes to HubSpot.
  - `submission-created` — handle form submissions, extract email + UTMs, upsert to HubSpot.
- **API routes** ([src/pages/api](src/pages/api)) — OAuth callback, mappings CRUD, debug-log fetch, HubSpot webhook receiver.
- **Helpers** ([src/backend/helpers/hubspot.ts](src/backend/helpers/hubspot.ts)) — HubSpot HTTP calls, property mapping, mapping-collection writes.

### HubSpot side ([hubspot/](hubspot/))

HubSpot Developer Project (config-as-code) deployed via the HubSpot CLI:

- [hubspot/src/app/app-hsmeta.json](hubspot/src/app/app-hsmeta.json) — app config: OAuth redirect URLs, required scopes (`oauth`, `crm.objects.contacts.read`, `crm.objects.contacts.write`, `forms`).
- [hubspot/src/app/webhooks/webhook-hsmeta.json](hubspot/src/app/webhooks/webhook-hsmeta.json) — webhook subscriptions for `contact.propertyChange` on `email`, `firstname`, `lastname`.

### Wix data collections

All NATIVE collections with `ANYONE` permissions, created via REST on the dev site:

- `hubspot-tokens` — keyed by `instanceId`. Stores access/refresh tokens.
- `contact-id-map` — keyed by `wixContactId`. Stores `hubspotContactId`, `lastWixUpdateAt`, `lastHubspotUpdateAt`.
- `field-mappings` — auto-keyed. Stores `{wixField, hubspotProperty}` pairs.
- `debug-log` — auto-keyed. Surfaces operational errors to the dashboard's View Errors button.

## Setup

### Prerequisites

- Wix CLI (`@wix/cli`) installed.
- HubSpot CLI (`hs`) installed.
- A Wix dev site with the app installed.
- A HubSpot developer account.

### Environment variables

Set on the Wix app via `wix env` (or the dashboard's Secrets tab):

```
HUBSPOT_CLIENT_ID=<your HubSpot app client id>
HUBSPOT_CLIENT_SECRET=<your HubSpot app client secret>
```

These are validated against the schema in [astro.config.mjs](astro.config.mjs).

### Wix app permissions

In the Wix Dev Center → Permissions, the app needs:

- `Manage Contacts` — required for `contacts.onContactCreated` / `onContactUpdated` events to fire.
- `Read Submissions` (`SCOPE.DC-FORMS.READ-SUBMISSIONS`) — required for `submissions.onSubmissionCreated` events to fire.

### HubSpot custom contact properties

If using the form submission flow with UTMs, pre-create these as custom contact properties in HubSpot (Settings → Properties → Create property → Single-line text):

- `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`

The internal name (API name) must match exactly.

### Form configuration (for form-submission feature)

1. Add a Wix Form to the published site with at minimum an Email field. If you also want UTMs synced, add 5 short-text fields with field IDs `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`. **Wix Forms locks field IDs at creation time** — set them when you first create each field.
2. In the page's Velo code panel, populate the UTM fields from URL query parameters:

   ```js
   import wixLocation from 'wix-location';

   const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];

   $w.onReady(() => {
     const query = wixLocation.query;
     const values = {};
     for (const key of UTM_KEYS) {
       if (query[key]) values[key] = query[key];
     }
     if (Object.keys(values).length === 0) return;
     $w('#wixForms1').setFieldValues(values);
   });
   ```

   Adjust `#wixForms1` to your form's element ID.

### Releasing

```bash
# Wix side
wix release

# HubSpot side
cd hubspot
hs project upload
```

Each `wix release` mints a new dashboard subdomain. After every release:

1. Update the OAuth `redirectUrls` in [hubspot/src/app/app-hsmeta.json](hubspot/src/app/app-hsmeta.json) and the webhook `targetUrl` in [hubspot/src/app/webhooks/webhook-hsmeta.json](hubspot/src/app/webhooks/webhook-hsmeta.json) to the new domain. Re-run `hs project upload`.
2. Uninstall + reinstall the app on the dev site (Wix's "Update" action does not pick up new releases reliably).
3. Reconnect HubSpot from the dashboard (token is per-instance and the new install has none).

## How to test

### Wix → HubSpot (contact sync)

1. Open the dev site's Contacts dashboard, edit a contact's first/last name.
2. Within a few seconds the contact appears (or updates) in HubSpot.

### Wix → HubSpot (form submission)

1. Visit the published site at `https://<your-site>/?utm_source=demo&utm_campaign=launch`.
2. Submit the form with a fresh email.
3. The contact appears in HubSpot with the UTM properties populated.

### HubSpot → Wix

1. In HubSpot, edit a contact's `email`, `firstname`, or `lastname`.
2. Within a few seconds the change appears in Wix's Contacts dashboard.

### Debug visibility

Click "View Errors" on the dashboard to see the most recent entries from the `debug-log` collection.

## Conflict resolution

Last-update-wins by timestamp.

- After a successful Wix → HubSpot sync, the corresponding `contact-id-map` row's `lastWixUpdateAt` is set to the current time.
- After a successful HubSpot → Wix sync (via the webhook), `lastHubspotUpdateAt` is set.
- When a Wix `contact-updated` event fires, the handler checks `entity._updatedDate <= lastHubspotUpdateAt + 10_000ms`. If true, the change is treated as an echo of HubSpot's write and skipped.
- When the HubSpot webhook fires, the handler checks `event.occurredAt <= lastWixUpdateAt + 10_000ms`. If true, the change is treated as an echo of Wix's write and skipped.

The 10-second window absorbs clock skew and propagation delay between systems.

## Known limitations

- **HubSpot redirect URI volatility.** Every `wix release` mints a new subdomain. Both the OAuth `redirectUrls` and the webhook `targetUrl` in the HubSpot project config must be updated and re-uploaded. HubSpot does not support wildcard redirect URIs.
- **Released app required for events.** Event extensions only fire on released apps + published sites, not in `wix dev` preview mode.
- **No automatic token refresh in events.** Tokens last 30 minutes. If they expire, Wix → HubSpot syncs will fail until the site owner reconnects HubSpot from the dashboard. (`getValidToken` in event extensions cannot import `astro:env/server` for the client secret needed to refresh.)
- **HubSpot → Wix webhook is scoped to email / firstname / lastname.** Other property changes are ignored. Field mappings configured in the dashboard apply only to the Wix → HubSpot direction.
- **Form-submission UTM extraction uses hardcoded field IDs and HubSpot property names** — not configurable via the Field Mapping UI.
- **Hidden form fields are not natively supported by Wix Forms.** UTMs are populated into visible fields via Velo on page load; URL query parameters are the only data source.
- **Form field IDs are locked at creation** by Wix Forms. The email field in the included form has key `email_2757`; if you swap forms, update [src/extensions/backend/events/submission-created/submission-created.ts](src/extensions/backend/events/submission-created/submission-created.ts) accordingly.
- **Cloudflare Workers runtime.** The app uses the Cloudflare adapter, so Node-only APIs (`node:crypto`, `Buffer`) are unavailable. The webhook handler uses the Web Crypto API for HMAC verification.
- **Conflict-resolution race window.** Two genuine writes within 10 seconds — one on each side — could lose the second write under unusual timing. Tightening this would require per-write echo tokens rather than time windows.
- **Single-form assumption.** The submission handler is wired to one form's field IDs; supporting multiple forms would need a per-form configuration layer.

## File map

```
contact-sync/
├── astro.config.mjs                    Cloudflare adapter + env schema
├── wix.config.json                     App / project / site IDs
├── package.json
├── src/
│   ├── extensions.ts                   Wires myPage + 3 event extensions
│   ├── types.ts                        FieldMapping type
│   ├── extensions/
│   │   ├── dashboard/pages/my-page/    Connect/disconnect, field mapping, View Errors
│   │   └── backend/events/
│   │       ├── contact-created/        Wix → HubSpot (create/upsert)
│   │       ├── contact-updated/        Wix → HubSpot (update) + echo guard
│   │       └── submission-created/     Form → HubSpot (upsert with UTMs)
│   ├── backend/
│   │   ├── auth.ts                     Token getter (no auto-refresh)
│   │   ├── oauth.ts                    Token exchange + refresh (API-route only)
│   │   └── helpers/hubspot.ts          HubSpot HTTP + property mapping
│   └── pages/api/
│       ├── auth/                       OAuth url, status, disconnect
│       ├── mappings.ts                 Field-mapping CRUD
│       ├── hubspot-properties.ts       Fetch HubSpot properties for mapping UI
│       ├── hubspot-callback.ts         OAuth callback
│       ├── hubspot-webhook.ts          HubSpot → Wix (HMAC, echo guard)
│       └── debug-log.ts                Fetch latest debug-log entries
└── hubspot/                            HubSpot Developer Project
    ├── hsproject.json
    └── src/app/
        ├── app-hsmeta.json             OAuth + scopes
        └── webhooks/
            └── webhook-hsmeta.json     Webhook subscriptions
```
