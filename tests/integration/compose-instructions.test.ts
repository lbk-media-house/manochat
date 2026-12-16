import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('isola o arquivo opcional de instruções e preserva linhas parecidas com configuração', () => {
  const dir = mkdtempSync(join(tmpdir(), 'manochat-compose-'));
  const config = (mode: string) => JSON.parse(execFileSync('docker', [
    'compose', '-p', 'manochat-test', 'config', '--format', 'json'
  ], {
    cwd: dir, encoding: 'utf8',
    env: {
      PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'test', MANOCHAT_MODE: mode,
      MASTER_KEY: 'synthetic', DB_PASSWORD: 'synthetic', NEXTAUTH_SECRET: 'synthetic',
      NEXTAUTH_URL: 'https://example.invalid', IG_WEBHOOK_VERIFY_TOKEN: 'synthetic'
    }
  })).services;

  try {
    copyFileSync('compose.yaml', join(dir, 'compose.yaml'));
    expect(config('live').worker.environment.LLM_INTENT_PROMPT).toBeFalsy();
    const text = 'Texto de exemplo\nPORT=exemplo\nNEXTAUTH_URL=exemplo\nADMIN_PASSWORD=exemplo\nFim';
    writeFileSync(join(dir, '.env.live.ia'), `LLM_INTENT_PROMPT='${text}'\nLLM_MODERATION_PROMPT='Outro'\n`);
    const { web, worker, setup, db } = config('live');
    expect(worker.environment.LLM_INTENT_PROMPT).toBe(text);
    expect(worker.environment.LLM_MODERATION_PROMPT).toBe('Outro');
    expect(worker.environment.ADMIN_PASSWORD).toBeUndefined();
    expect(web.environment.NEXTAUTH_URL).toBe('https://example.invalid');
    for (const service of [web, setup, db, config('demo').worker]) {
      expect(service.environment.LLM_INTENT_PROMPT).toBeFalsy();
      expect(service.environment.LLM_MODERATION_PROMPT).toBeFalsy();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
