import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    hookTimeout: 180_000,
    testTimeout: 30_000,
    reporters: ['default', 'junit'],
    outputFile: { junit: './coverage/test-results.xml' },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'json-summary', 'html'],
      reportsDirectory: './coverage',
      include: ['src/**/*.ts'],
      // Portas são só interfaces; o servidor local é a casca HTTP do ambiente de desenvolvimento.
      exclude: ['src/domain/portas/**', 'src/local/servidor.ts'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
