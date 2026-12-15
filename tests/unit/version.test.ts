import { describe, it, expect } from 'vitest';
import pkg from '@/package.json';
import { APP_VERSION, appVersion } from '@/lib/version';

describe('appVersion', () => {
  it('usa a tag do release (APP_VERSION do build), sem o v', () => {
    expect(appVersion('v1.4.2')).toBe('1.4.2');
    expect(appVersion(' 2.0.10 ')).toBe('2.0.10');
  });
  it('sem tag válida, vale o package.json', () => {
    for (const tag of ['', 'main', 'v1.2', '1.2.3-rc.1', 'a9491fc']) expect(appVersion(tag)).toBe(pkg.version);
  });
  it('APP_VERSION é SemVer', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
