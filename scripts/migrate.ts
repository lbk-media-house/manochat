import 'dotenv/config';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

async function main() {
  const connectionString = process.env.DATABASE_URL!;
  const sql = postgres(connectionString, { max: 1 });
  const db = drizzle(sql);
  await migrate(db, { migrationsFolder: './lib/db/migrations' });
  await sql.end();
  console.log('Migrations applied.');
}

main().catch(_err => { console.error('Não foi possível aplicar as migrações. Confira o banco de dados.'); process.exit(1); });
