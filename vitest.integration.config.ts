import { defineConfig } from 'vitest/config';
import path from 'node:path';

const url = new URL(process.env.TEST_DATABASE_URL || 'https://invalid');
if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost','127.0.0.1','test-db'].includes(url.hostname) ||
    url.pathname !== '/manochat_test' || url.search || url.hash) {
  throw new Error('Defina TEST_DATABASE_URL para o banco descartável local manochat_test.');
}
process.env.DATABASE_URL = url.href;
delete process.env.MANOCHAT_MODE;
delete process.env.MANOCHAT_IG_LOGIN;
export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, './') } },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/integration/**/*.test.ts'],
    testTimeout: 30000,
    // Um arquivo por vez: todos usam o mesmo banco e limpam as tabelas no beforeAll/beforeEach.
    // Em paralelo, um arquivo apagava os dados do outro no meio do teste.
    fileParallelism: false,
  }
});
