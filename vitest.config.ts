import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/**/tests/**/*.test.ts',
      'locus-server/src/**/*.test.ts',
      'locus/src/**/*.test.ts',
    ],
    environment: 'node',
  },
});
