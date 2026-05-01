// @ts-check
import { defineConfig, envField } from 'astro/config';
import wix from '@wix/astro';
import react from "@astrojs/react";
import cloudflare from "@astrojs/cloudflare";

export default defineConfig({
  output: "server",
  adapter: cloudflare(),
  integrations: [wix(), react()],
  image: { domains: ["static.wixstatic.com"] },
  security: { checkOrigin: false },
  devToolbar: { enabled: false },
  env: {
    schema: {
      HUBSPOT_CLIENT_ID: envField.string({ context: 'server', access: 'secret' }),
      HUBSPOT_CLIENT_SECRET: envField.string({ context: 'server', access: 'secret' }),
    },
  },
});
