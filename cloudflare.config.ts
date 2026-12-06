import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'cet6-vocab-studio',
    compatibilityDate: '2026-12-04',
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
    assets: {
      notFoundHandling: 'single-page-application',
    },
  },
});
