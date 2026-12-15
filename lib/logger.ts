import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  serializers: { err: () => ({ type: 'error' }) },
  redact: {
    paths: [
      'ip', 'email', 'url', 'primaryTerm', 'mediaId', 'accountId', 'issues', 'access_token',
      '*.access_token',
      '*.*.access_token',
      'token',
      '*.token',
      'password',
      '*.password',
      'passwordHash',
      '*.passwordHash',
      'igAccessToken',
      '*.igAccessToken',
      'webhookVerifyToken',
      '*.webhookVerifyToken',
      'MASTER_KEY',
      'NEXTAUTH_SECRET',
      'META_APP_SECRET',
      'authorization',
      'Authorization',
      '*.authorization',
      '*.Authorization',
      'headers.authorization',
      'headers.Authorization',
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]'
    ],
    censor: '[REDACTED]'
  },
  transport: process.env.NODE_ENV === 'development'
    ? { target: 'pino-pretty', options: { colorize: true } }
    : undefined
});
