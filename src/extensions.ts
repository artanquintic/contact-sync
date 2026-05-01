import { app } from '@wix/astro/builders';
import myPage from './extensions/dashboard/pages/my-page/my-page.extension';

import contactCreated from './extensions/backend/events/contact-created/contact-created.extension.ts';

import contactUpdated from './extensions/backend/events/contact-updated/contact-updated.extension.ts';

import submissionCreated from './extensions/backend/events/submission-created/submission-created.extension.ts';

export default app().use(myPage).use(contactCreated).use(contactUpdated).use(submissionCreated);
