import nextAuthMiddleware from 'next-auth/middleware';

export const proxy = nextAuthMiddleware;
export const config = { matcher: ['/((?!api/auth|api/webhook|api/health|api/live|api/keywords|api/instagram/callback|login|r/|reports/|_next/static|_next/image|favicon).*)'] };
