import pkg from '@/package.json';

export function appVersion(tag: string | undefined = process.env.APP_VERSION): string {
  const v = (tag ?? '').trim().replace(/^v/, '');
  return /^\d+\.\d+\.\d+$/.test(v) ? v : pkg.version;
}

export const APP_VERSION: string = appVersion();
