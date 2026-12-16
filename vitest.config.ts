import { defineConfig } from 'vitest/config';
import path from 'node:path';

delete process.env.MANOCHAT_MODE;
delete process.env.MANOCHAT_IG_LOGIN;
export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, './') } },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
  }
});
