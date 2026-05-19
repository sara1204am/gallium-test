import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    globals: false,
  },
  resolve: {
    alias: {
      '@ga10/shared': path.resolve(__dirname, '../../packages/shared/src'),
      // Resolve sub-path imports like @ga10/shared/report-canvas/expression
      '@ga10/shared/report-canvas/expression': path.resolve(
        __dirname,
        '../../packages/shared/src/report-canvas/expression',
      ),
    },
  },
});
