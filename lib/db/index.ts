import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL not set');

const queryClient = postgres(connectionString, { max: 10, onnotice: () => {} });
export const db = drizzle(queryClient, { schema });
export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export * from './schema';
