import { withAuth } from 'next-auth/middleware';
import { tokenUser } from '@/lib/token-user';

export const proxy = withAuth({ callbacks: { authorized: async ({ token }) => await tokenUser(token) !== null } });
export const config = { matcher: ['/((?!api/auth|api/webhook|api/health|api/live|api/keywords|api/v1/|api/mcp|api/instagram/callback|login|r/|reports/|invite/|_next/static|_next/image|favicon).*)'] };
