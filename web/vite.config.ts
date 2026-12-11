import { defineConfig } from 'vitest/config';

export default defineConfig({
  server: {
    headers: {
      // Firebase signInWithPopup needs the opener link kept for popups.
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    },
  },
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
});
