import nextAuthMiddleware from 'next-auth/middleware';

export const proxy = nextAuthMiddleware;
export const config = { matcher: ['/((?!api/auth|api/webhook|api/health|api/live|api/keywords|api/v1/|api/mcp|api/instagram/callback|login|r/|reports/|_next/static|_next/image|favicon).*)'] };
