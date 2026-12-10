import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    // Backup tests run PBKDF2 at 600,000 iterations, which is slow on CI runners.
    testTimeout: 30_000,
  },
});
