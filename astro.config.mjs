import { defineConfig } from 'astro/config';

// BASE_PATH is set by the deploy when the site lives under a sub-path.
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  devToolbar: { enabled: false },
});
