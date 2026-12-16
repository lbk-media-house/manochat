import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

it.each(['scripts/setup.ts', 'worker/index.ts'])('%s rejeita prazo inválido antes de acessar o banco', entry => {
  const invalid = 'entrada-invalida-de-teste';
  const result = spawnSync(process.execPath, ['--import', 'tsx', entry], {
    env: {
      NODE_ENV: 'test',
      DOTENV_CONFIG_PATH: '/dev/null',
      DATABASE_URL: 'postgres://127.0.0.1:1/manochat_test',
      MANOCHAT_MODE: 'demo',
      MANOCHAT_RETENTION_EVENTS_DAYS: '7',
      MANOCHAT_RETENTION_DEDUP_DAYS: invalid
    },
    encoding: 'utf8',
    timeout: 4000
  });
  expect(result.status).toBe(1);
  const logs = result.stdout + result.stderr;
  expect(logs).toContain('MANOCHAT_RETENTION_DEDUP_DAYS');
  expect(logs).not.toContain(invalid);
});
