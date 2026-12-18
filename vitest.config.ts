import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    exclude: ['**/*.stats.test.ts', '**/node_modules/**'],
    coverage: {
      provider: 'v8',
      include: ['src/sim/**', 'src/bots/**', 'src/app/**', 'src/shared/**'],
      exclude: [
        '**/*.test.ts',
        'src/app/boot.ts',
        'src/app/gameConfig.ts',
        'src/app/debugApi.ts',
        'src/app/errorTrap.ts',
        'src/sim/testing.ts',
        'src/sim/types.ts',
        'src/app/flowTypes.ts',
        'src/app/saveTypes.ts',
      ],
      thresholds: { lines: 80, branches: 80 },
    },
  },
});
